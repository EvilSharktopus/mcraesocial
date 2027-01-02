// src/pages/CountryProject.jsx
//
// Defend 2040, student side. Claim a country in your group, then four steps:
// read, map, prepare, defend. Nothing has a date; the teacher opens the
// project, and later the defence, from the Defend 2040 tab.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { deleteDoc, doc, runTransaction, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../auth/AuthContext';
import NavBar from '../components/NavBar';
import DiplomaExtractorModal from '../components/DiplomaExtractorModal';
import CpMap from '../components/cp/CpMap';
import NotesPanel from '../components/cp/NotesPanel';
import ReadStep from '../components/cp/ReadStep';
import MapStep from '../components/cp/MapStep';
import PrepareStep from '../components/cp/PrepareStep';
import DefendStep from '../components/cp/DefendStep';
import { EditGroup, MakeGroup } from '../components/cp/GroupStep';
import { ARTICLES } from '../data/cpArticles';
import {
  COUNTRIES, COUNTRY_IDS, CP, CP_STEPS, MARK_PARTS, PURPOSES, answerDone, countryOf, marksTotal,
  extraCount, placedCount, questionCount, readWork, speakers, workId,
} from '../data/cp';
import { SAVE_TEXT, useAutosave, useCpSettings, useLiveDoc, useLiveRows } from '../hooks/useCp';
import '../components/cp/cp.css';

const createdMs = (x) => x.createdAt?.toMillis?.() ?? 0;
const byDate = (rows) => [...rows].sort((a, b) => createdMs(a) - createdMs(b));

const Message = ({ title, children }) => (
  <div className="cp-card cp-stack" style={{ maxWidth: 560 }}><h1>{title}</h1><div>{children}</div></div>
);

// ── Choosing a country ──
function ClaimCountry({ group, uid, canWrite, run }) {
  const claim = (c) => run(() => runTransaction(db, async (tx) => {
    const ref = doc(db, CP.groups, group.id);
    const now = (await tx.get(ref)).data();
    if (now.countries?.[c] && now.countries[c] !== uid) throw new Error('Someone in your group just took that one. Choose another.');
    const mine = countryOf(now, uid);
    tx.update(ref, { [`countries.${c}`]: uid, ...(mine && mine !== c ? { [`countries.${mine}`]: null } : {}) });
  }));
  return (
    <div className="cp-stack" style={{ maxWidth: 760 }}>
      <h1>Choose your country</h1>
      <p>Everyone in {group.name || 'your group'} takes a different one. You’ll read its story, decide where it’s heading by 2040, and defend that to the others. Once you choose, only Mr. McRae can change it.</p>
      <div className="cp-two">
        {COUNTRY_IDS.map(c => {
          const taken = group.countries?.[c];
          return (
            <button key={c} type="button" className="cp-btn" style={{ minHeight: 84 }} disabled={!!taken || !canWrite} onClick={() => claim(c)}>
              <span className="cp-big" style={{ display: 'block' }}>{COUNTRIES[c].name}</span>
              <span className="cp-mut">{taken ? `Taken by ${group.names?.[taken] || 'someone'}` : ARTICLES[c] ? 'Free' : 'Free, article still to come'}</span>
            </button>
          );
        })}
      </div>
      <p className="cp-mut">In your group: {group.memberUids.map(u => (u === uid ? 'you' : group.names?.[u] || 'a classmate')).join(', ')}.
        {group.typed?.length > 0 && ` Waiting for Mr. McRae to connect ${group.typed.join(', ')}.`}</p>
    </div>
  );
}

function Marks({ marks }) {
  const total = marksTotal(marks);
  return (
    <section className="cp-card cp-stack" style={{ marginBottom: 24 }}>
      <h2>Your mark{total ? `: ${total.got} out of ${total.out}` : ''}</h2>
      <ul>
        {MARK_PARTS.filter(p => typeof marks[p.id] === 'number').map(p => <li key={p.id}>{p.label}: {marks[p.id]} out of {p.out}</li>)}
      </ul>
      {marks.comment && <p style={{ whiteSpace: 'pre-wrap' }}>{marks.comment}</p>}
    </section>
  );
}

// ── The map on paper ──
function PrintSheet({ country, work, name }) {
  return createPortal(
    <div className="cp-sheet">
      <h1 style={{ fontSize: 26, fontWeight: 800 }}>{COUNTRIES[country].name} to 2040</h1>
      <p style={{ marginBottom: 12 }}>{name}</p>
      <CpMap country={COUNTRIES[country].name} swings={work.swings} position={work.position} width={680} />
    </div>, document.body);
}

// ── The four steps ──
function Workspace({ group, country, user, saved, savedAt, canWrite, canDefend, run, toast }) {
  const uid = user.uid;
  const article = ARTICLES[country];
  const [step, setStep] = useState(0);
  const [filter, setFilter] = useState('all');
  const [notesOpen, setNotesOpen] = useState(false);
  const [jump, setJump] = useState(null);
  const [flagging, setFlagging] = useState(null);
  const readingId = `country-${country}`;

  const { fields: work, edit, state } = useAutosave({
    initial: saved, savedAt, draftKey: `pg-cp-work:${uid}:${country}`, canWrite,
    save: (changed) => setDoc(doc(db, CP.work, workId(uid, country)),
      { uid, country, groupId: group.id, ...changed, updatedAt: serverTimestamp() }, { merge: true }),
  });

  const noteRows = useLiveRows(CP.notes, [['uid', '==', uid], ['country', '==', country]]);
  const flagRows = useLiveRows('diplomaFlags', [['uid', '==', uid]]);
  const notes = useMemo(() => byDate(noteRows.rows), [noteRows.rows]);
  const flags = useMemo(() => byDate(flagRows.rows.filter(f => f.readingId === readingId)).reverse(), [flagRows.rows, readingId]);

  const asked = useLiveRows(CP.answers, [['groupId', '==', group.id], ['asker', '==', uid]], canDefend);
  const heard = useLiveRows(CP.answers, [['groupId', '==', group.id], ['speaker', '==', uid]], canDefend);
  const others = speakers(group).filter(p => p.uid !== uid);
  const them = others.map(o => o.country);

  const go = (i) => {
    setStep(i); setNotesOpen(false); setJump(null);
    setFilter(['all', 'history', 'future', 'all'][i]);
    window.scrollTo(0, 0);
  };

  const putNote = (id, data) => run(() => setDoc(doc(db, CP.notes, id), data));
  const saveNote = (sel, purpose) => {
    const id = crypto.randomUUID();
    putNote(id, { uid, country, purpose, quote: sel.quote, segs: sel.segs, note: '', createdAt: serverTimestamp() });
    if (filter !== 'all' && filter !== purpose) setFilter('all');
    toast(`Saved for ${PURPOSES[purpose]}.`, () => run(() => deleteDoc(doc(db, CP.notes, id))));
  };
  // Evidence points at a note by id, so undo puts back the same id.
  const deleteNote = (n) => {
    const { id, ...data } = n;
    run(() => deleteDoc(doc(db, CP.notes, id)));
    toast('Note deleted.', () => putNote(id, data));
  };
  const onMark = (id) => {
    setFilter('all');
    requestAnimationFrame(() => {
      const el = document.getElementById(`cp-note-${id}`);
      if (el?.offsetParent) { el.scrollIntoView({ block: 'nearest' }); el.focus({ preventScroll: true }); }
    });
  };

  const print = () => {
    document.body.classList.add('cp-printing');
    window.addEventListener('afterprint', () => document.body.classList.remove('cp-printing'), { once: true });
    window.print();
  };
  // Answers are written here, in their own words, as on the November project.
  const noPaste = {
    onPaste: e => { e.preventDefault(); toast('Pasting is off in the answer boxes. Type it in your own words.'); },
    onDrop: e => e.preventDefault(),
  };

  const sub = [
    `${notes.length} ${notes.length === 1 ? 'note' : 'notes'} saved`,
    work.swings.length ? `${placedCount(work)} of ${work.swings.length} placed` : 'Article to come',
    `${questionCount(work, them)} of ${others.length * 2} questions${extraCount(work, them) ? `, ${extraCount(work, them)} extra` : ''}`,
    canDefend ? `${asked.rows.filter(answerDone).length} of ${others.length} answers` : 'Not open yet',
  ];
  const titles = [
    [article?.title ?? COUNTRIES[country].name, 'Highlight anything worth keeping. Flag it for the diploma, or save it for this project and say what it’s for.'],
    ['Map the swings', `Drag each point left or right to place ${COUNTRIES[country].the} at that turning point, or use the sliders. Then add evidence from your notes. The dashed line runs to your 2040 position.`],
    ['Prepare to defend', `Settle where ${COUNTRIES[country].the} is heading by 2040, then write two questions for each person in your group.`],
    ['Defend 2040', 'One person speaks with only their printed map. Everyone else asks the questions and records the answers.'],
  ];
  const withNotes = (step === 0 && article) || step === 2;
  const main = [
    article
      ? <ReadStep article={article} notes={notes} canWrite={canWrite} paused={!!flagging} onSave={saveNote} onFlag={setFlagging} onMark={onMark} jump={jump} />
      : <p className="cp-card">The article for {COUNTRIES[country].the} isn’t ready yet. Mr. McRae will tell you when it is.</p>,
    article
      ? <MapStep country={COUNTRIES[country].name} work={work} edit={edit} notes={notes} canWrite={canWrite} toast={toast} />
      : <p className="cp-card">Your map starts once the article is ready.</p>,
    <PrepareStep country={country} group={group} work={work} edit={edit} notes={notes} canWrite={canWrite} onPrint={print} />,
    canDefend
      ? <DefendStep group={group} uid={uid} country={country} work={work} asked={asked} heard={heard} canWrite={canDefend} onPrint={print} run={run} />
      : <p className="cp-card">Mr. McRae opens this step when the defences begin. Until then, finish your map and your questions.</p>,
  ][step];

  return (
    <>
      <nav className="cp-steps" aria-label="Steps">
        {CP_STEPS.map((s, i) => (
          <button key={s} type="button" aria-current={step === i ? 'step' : undefined} onClick={() => go(i)}><b>{s}</b><small>{sub[i]}</small></button>
        ))}
      </nav>
      <main className="mx-auto w-full px-5 py-8" style={{ maxWidth: 1120 }} {...(step > 0 ? noPaste : {})}>
        <div style={{ marginBottom: 24, maxWidth: 720 }}>
          <h1>{titles[step][0]}</h1>
          <p style={{ marginTop: 6 }}>{titles[step][1]}</p>
          {step < 3 && <p className="cp-mut" role="status" style={state === 'error' || state === 'refused' ? { color: 'var(--cp-bad)' } : undefined}>
            {canWrite ? SAVE_TEXT[state] : 'This is closed, so you can look but not change anything.'}</p>}
        </div>
        <div className={withNotes ? 'cp-side' : undefined}>
          <div>
            {main}
            {step < 3 && <button type="button" className="cp-btn p" style={{ marginTop: 28 }} onClick={() => go(step + 1)}>Next: {CP_STEPS[step + 1]}</button>}
          </div>
          {withNotes && (
            <NotesPanel notes={notes} flags={flags} filter={filter} setFilter={setFilter} open={notesOpen} setOpen={setNotesOpen} canWrite={canWrite}
              onNote={(id, note) => run(() => updateDoc(doc(db, CP.notes, id), { note }))} onDelete={deleteNote}
              onJump={n => { setStep(0); setNotesOpen(false); setJump({ ...n }); }}
              use={step === 2 ? {
                ids: work.position.ev,
                add: id => { edit(w => ({ position: { ...w.position, ev: [...w.position.ev, id] } })); toast('Added to your 2040 position.'); },
              } : null} />
          )}
        </div>
      </main>
      <PrintSheet country={country} work={work} name={group.names?.[uid] || ''} />
      <DiplomaExtractorModal isOpen={!!flagging} selectedText={flagging?.quote ?? ''} readingId={readingId}
        readingTitle={article?.title ?? COUNTRIES[country].name} onClose={() => setFlagging(null)} />
    </>
  );
}

function LoadWork({ uid, country, ...rest }) {
  const live = useLiveDoc(CP.work, workId(uid, country));
  // The form keeps its own state from here on; only the first copy is used.
  if (!live.ready) return <p className="cp-mut p-6">Loading your project…</p>;
  if (live.denied) return <div className="p-6"><Message title="Couldn’t load your project">Reload the page. If it happens again, tell Mr. McRae.</Message></div>;
  return <Workspace country={country} saved={readWork(live.data, ARTICLES[country])} savedAt={live.data?.updatedAt?.toMillis?.() ?? 0} {...rest} />;
}

// `preview` is the teacher's practice group: the same page, under their account.
export default function CountryProject({ preview = false }) {
  const { user } = useAuth();
  const uid = user?.uid;
  const settings = useCpSettings();
  const groups = useLiveRows(CP.groups, [['memberUids', 'array-contains', uid ?? '']], !!uid);
  const lists = useLiveRows(CP.lists, [['uids', 'array-contains', uid ?? '']], !!uid && !preview);
  const marks = useLiveRows(CP.marks, [['uid', '==', uid ?? ''], ['released', '==', true]], !!uid && !preview);
  const [note, setNote] = useState(null);   // { text, undo }
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const toast = useCallback((text, undo) => {
    clearTimeout(timer.current);
    setNote({ text, undo });
    timer.current = setTimeout(() => setNote(null), 6000);
  }, []);
  const run = useCallback(async (fn) => {
    try { await fn(); }
    catch (err) {
      console.error('Defend 2040 save failed', err);
      toast(err.code === 'permission-denied' ? 'That didn’t save, because this part is closed. Tell Mr. McRae if it should be open.'
        : err.code ? 'That didn’t save. Check your connection and try again.' : err.message);
    }
  }, [toast]);

  const group = groups.rows.find(g => !!g.preview === preview) ?? null;
  const country = countryOf(group, uid);
  const canWrite = preview || (settings.data?.openUids ?? []).includes(uid);
  const canDefend = preview || (settings.data?.defendUids ?? []).includes(uid);

  // Groups students make: the class list has to be open, and so does the project.
  const list = canWrite ? lists.rows.find(l => l.open && (!group || l.id === group.list)) : null;
  const makes = list && group?.createdBy === uid;

  let body;
  if (!settings.ready || !groups.ready || (!group && !preview && !lists.ready)) body = <p className="cp-mut p-6">Loading…</p>;
  else if (!group && list) body = <main className="mx-auto w-full px-5 py-8" style={{ maxWidth: 1120 }}><MakeGroup list={list} uid={uid} run={run} /></main>;
  else if (!group) {
    body = <div className="p-6"><Message title="Defend 2040">
      {preview ? 'Make a practice group first, in the Defend 2040 tab.' : 'You’re not in a group yet. Once Mr. McRae sets it up, this page fills in by itself.'}
    </Message></div>;
  } else if (!country) body = <main className="mx-auto w-full px-5 py-8" style={{ maxWidth: 1120 }}>
    {makes && <div style={{ maxWidth: 760, marginBottom: 32 }}><EditGroup group={group} list={list} uid={uid} run={run} /></div>}
    <ClaimCountry group={group} uid={uid} canWrite={canWrite} run={run} /></main>;
  else {
    body = (
      <>
        {marks.rows[0] && <div className="mx-auto w-full px-5 pt-6" style={{ maxWidth: 1120 }}><Marks marks={marks.rows[0]} /></div>}
        {makes && <div className="mx-auto w-full px-5 py-4" style={{ maxWidth: 1120 }}>
          <details><summary className="cp-sum">Change who’s in your group</summary><EditGroup group={group} list={list} uid={uid} run={run} /></details></div>}
        <LoadWork key={workId(uid, country)} uid={uid} country={country} user={user} group={group} canWrite={canWrite} canDefend={canDefend} run={run} toast={toast} />
      </>
    );
  }

  return (
    <div className="cp min-h-screen" style={{ backgroundColor: 'var(--pg-bg)' }}>
      <NavBar backTo={preview ? '/teacher' : '/dashboard'} backLabel={preview ? 'Teacher' : 'Dashboard'}
        extra={country && <span className="cp-mut">{group.name ? `${group.name}, ` : ''}{COUNTRIES[country].name}</span>} />
      {body}
      {note && (
        <div className="cp-toast" role="status">
          <span>{note.text}</span>
          {note.undo && <button type="button" onClick={() => { note.undo(); setNote(null); }}>Undo</button>}
        </div>
      )}
    </div>
  );
}
