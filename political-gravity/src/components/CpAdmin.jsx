// src/components/CpAdmin.jsx
//
// The teacher's side of Defend 2040: which classes it is open to, the
// groups, what each student has done, and the marks.
//
// A "class" is the Desk roster's course + stream, as it is for the final
// project. Students cannot read the roster, so what is open is stored as a
// list of student uids, which is also what the security rules check.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { arrayRemove, arrayUnion, deleteField, doc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../auth/AuthContext';
import { useRoster, nameFor } from '../hooks/useRoster';
import { useCpSettings, useLiveRows } from '../hooks/useCp';
import { classKeyOf } from '../data/finalProject';
import { positionLabel } from '../data/readings';
import { ARTICLES } from '../data/cpArticles';
import {
  COUNTRIES, COUNTRY_IDS, CP, CP_SETTINGS_ID, MARK_PARTS, QUESTIONS_EACH, RULES, RULE_IDS, answerDone, askedCount, countryOf,
  exchanges, extraCount, isFull, listIdOf, marksTotal,
  placedCount, questionCount, readWork, ruleResult, speakers, splitIntoGroups,
} from '../data/cp';
import CpMap from './cp/CpMap';
import { Evidence, Tag } from './cp/bits';
import './cp/cp.css';

const ALL = [];
const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));
const settingsRef = () => doc(db, CP.settings, CP_SETTINGS_ID);
const groupRef = (id) => doc(db, CP.groups, id);
const listRef = (classKey) => doc(db, CP.lists, listIdOf(classKey));
const RESYNC_MS = 1500;
const first = (roster, uid) => String(roster[uid]?.firstName ?? '').trim() || 'Student';

// What a class's list should say, from the roster and the groups as they stand.
function listFor(classKey, uids, roster, groups, saved) {
  const names = Object.fromEntries(uids.map(u => [u, saved?.labels?.[u] || first(roster, u)]));
  const taken = Object.fromEntries(groups.filter(g => !g.preview).flatMap(g => g.memberUids.filter(u => names[u]).map(u => [u, g.id])));
  return { classKey, uids: [...uids].sort(), names, taken };
}
const sameMap = (a = {}, b = {}) => sameSet(Object.keys(a), Object.keys(b)) && Object.keys(a).every(k => a[k] === b[k]);
const newId = () => crypto.randomUUID();
const VERDICT = { fair: 'The speaker agreed this is fair', fix: 'The speaker says this isn’t what they said' };

const Said = ({ label, children }) => (
  <div><span className="cp-lab" style={{ marginBottom: 0 }}>{label}</span><p style={{ whiteSpace: 'pre-wrap' }}>{children || <span className="cp-mut">Nothing yet</span>}</p></div>
);

// Everything one person asked one speaker, and what was said back.
const Exchanges = ({ a }) => exchanges(a).map((x, i) => <div key={i}><p><b>{x.question || 'No question written'}</b></p><p>{x.answer}</p></div>);

// ── Marks ──
function MarkForm({ uid, marks, run }) {
  const [m, setM] = useState(() => Object.fromEntries(MARK_PARTS.map(p => [p.id, marks?.[p.id] ?? ''])));
  const [comment, setComment] = useState(marks?.comment ?? '');
  const [state, setState] = useState('');
  const numbers = Object.fromEntries(MARK_PARTS.map(p => [p.id, m[p.id] === '' ? null : Number(m[p.id])]));
  const bad = MARK_PARTS.find(p => numbers[p.id] !== null && !(numbers[p.id] >= 0 && numbers[p.id] <= p.out));
  const total = marksTotal(numbers);
  const save = async (released) => {
    const ok = await run('Saving the mark', () => setDoc(doc(db, CP.marks, uid),
      { uid, ...numbers, comment: comment.trim(), released, markedAt: serverTimestamp() }, { merge: true }));
    if (ok) setState(released ? 'Saved. The student can see it.' : 'Saved. The student can’t see it yet.');
  };
  return (
    <section className="cp-stack">
      <h3>Marks{total ? `: ${total.got} out of ${total.out}` : ''}</h3>
      <div className="cp-two">
        {MARK_PARTS.map(p => (
          <label key={p.id} className="block">
            <span className="cp-lab">{p.label}, out of {p.out}</span>
            <input type="number" min="0" max={p.out} className="cp-in" value={m[p.id]} onChange={e => { setM({ ...m, [p.id]: e.target.value }); setState(''); }} />
            <span className="cp-mut">{p.hint}</span>
          </label>
        ))}
      </div>
      <label className="block">
        <span className="cp-lab">Comment</span>
        <textarea className="cp-in" value={comment} onChange={e => { setComment(e.target.value); setState(''); }} />
      </label>
      {bad && <p role="alert" style={{ color: 'var(--cp-bad)' }}>{bad.label} is out of {bad.out}.</p>}
      <div className="cp-row">
        <button type="button" className="cp-btn s p" disabled={!!bad} onClick={() => save(!!marks?.released)}>Save</button>
        <button type="button" className="cp-btn s" disabled={!!bad} onClick={() => save(!marks?.released)}>{marks?.released ? 'Save and hide from student' : 'Save and show to student'}</button>
        <span className="cp-mut" role="status">{state}</span>
      </div>
    </section>
  );
}

// ── One student ──
function StudentDetail({ uid, name, group, data, run, onClose }) {
  const country = countryOf(group, uid);
  const work = readWork(data.work[`${uid}_${country}`], ARTICLES[country]);
  const notes = data.notes.filter(n => n.uid === uid && n.country === country);
  const people = speakers(group);
  const pos = work.position;
  const byUid = Object.fromEntries(people.map(p => [p.uid, `${p.name}, ${COUNTRIES[p.country].name}`]));
  const asked = data.answers.filter(a => a.asker === uid && a.groupId === group.id);
  const heard = data.answers.filter(a => a.speaker === uid && a.groupId === group.id);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 overflow-y-auto" style={{ backgroundColor: 'rgba(0,0,0,0.55)' }} onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`${name}, Defend 2040`} className="cp-card w-full max-w-5xl my-4 cp-stack" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div><h2>{name}</h2><p className="cp-mut">{group.name}{country ? `, ${COUNTRIES[country].name}` : ', no country yet'}</p></div>
          <button type="button" className="cp-btn s" onClick={onClose}>Close</button>
        </div>
        {country && (
          <>
            <div className="cp-duo">
              <div className="cp-map" style={{ position: 'static' }}><CpMap country={COUNTRIES[country].name} swings={work.swings} position={pos} /></div>
              <div className="cp-stack">
                <h3>2040 position</h3>
                <Said label="Where it’s heading">{pos.text}</Said>
                <Said label="Economic and political">{[pos.e && `Economic: ${positionLabel(pos.e)}`, pos.p && `Political: ${positionLabel(pos.p)}`].filter(Boolean).join('. ')}</Said>
                <Said label="Ideologies">{pos.ideologies.join(', ')}</Said>
                <Said label="Who gains the most">{pos.gain}</Said>
                <Said label="Who loses the most, and how they could stop it">{pos.lose}</Said>
                <Said label="A good direction?">{[pos.good, pos.why].filter(Boolean).join('. ')}</Said>
                <Evidence ids={pos.ev} notes={notes} />
              </div>
            </div>
            <details><summary className="cp-sum">Evidence on the map, and all {notes.length} notes</summary>
              <div className="cp-stack" style={{ marginTop: 10 }}>
                {work.swings.map((s, i) => <div key={i}><b>{s.year} {s.name}</b><Evidence ids={s.ev} notes={notes} />{!s.ev.length && <p className="cp-mut">No evidence yet</p>}</div>)}
                {notes.map(n => <div key={n.id}><Tag purpose={n.purpose} /> “{n.quote}” {n.note && <b>{n.note}</b>}</div>)}
              </div>
            </details>
            <div className="cp-two">
              <section className="cp-stack">
                <h3>Defending: what others wrote down</h3>
                {heard.map(a => (
                  <div key={a.id} className="cp-saying"><p className="cp-mut">{byUid[a.asker] ?? 'A former member'} asked</p><Exchanges a={a} />
                    <p className="cp-mut">{a.rating ? `Rated ${a.rating} out of 5. ${a.why ?? ''}` : 'Not rated yet'}</p><p className="cp-mut">{VERDICT[a.verdict] ?? 'The speaker hasn’t checked this'}</p></div>
                ))}
                {!heard.length && <p className="cp-mut">Nobody has recorded an answer yet.</p>}
              </section>
              <section className="cp-stack">
                <h3>Questioning: what they wrote down</h3>
                {asked.map(a => (
                  <div key={a.id} className="cp-saying"><p className="cp-mut">To {byUid[a.speaker] ?? 'a former member'}</p><Exchanges a={a} />
                    <p>{a.rating ? `Rated ${a.rating} out of 5. ` : ''}{a.why}</p>{a.link && <p>Link: {a.link}</p>}<p className="cp-mut">{VERDICT[a.verdict] ?? 'The speaker hasn’t checked this'}</p></div>
                ))}
                {!asked.length && <p className="cp-mut">Nothing recorded yet.</p>}
                <details><summary className="cp-sum">Questions they prepared</summary>
                  {people.filter(p => p.uid !== uid).map(p => <Said key={p.uid} label={COUNTRIES[p.country].name}>{[work.questions[p.country]?.main, work.questions[p.country]?.backup && `Backup: ${work.questions[p.country].backup}`,
                    ...(work.questions[p.country]?.more ?? []).filter(Boolean).map(q => `Extra: ${q}`)].filter(Boolean).join('\n')}</Said>)}
                </details>
              </section>
            </div>
          </>
        )}
        <MarkForm uid={uid} marks={data.marks[uid]} run={run} />
      </div>
    </div>
  );
}

// ── What the group decided together ──
const where = (v) => (v ? positionLabel(v).toLowerCase() : 'not placed');

function GroupRecord({ group, shared }) {
  const people = speakers(group);
  if (!shared) return <p className="cp-mut">The group hasn’t started the spectrum or the debates.</p>;
  return (
    <div className="cp-stack" style={{ marginTop: 10 }}>
      {people.map(({ country: c }) => (
        <p key={c}><b>{COUNTRIES[c].name} in 2040:</b> {where(shared.spectrum?.e?.[c])} on economics, {where(shared.spectrum?.p?.[c])} on politics. {shared.reasons?.[c]}</p>
      ))}
      {RULE_IDS.map(id => (
        <div key={id} className="cp-saying">
          <b>{RULES[id].title}. {ruleResult(people, shared.votes?.[id]?.last)}</b>
          {people.map(({ country: c }) => {
            const v = shared.votes?.[id] ?? {};
            const word = (x) => ({ 1: 'sign', '-1': 'refuse' }[x] ?? 'no vote');
            return <p key={c}>{COUNTRIES[c].name}: {word(v.first?.[c])}, then {word(v.last?.[c])}. {shared.cases?.[id]?.[c]}</p>;
          })}
          {shared.moved?.[id] && <p>What changed a vote: {shared.moved[id]}</p>}
        </div>
      ))}
    </div>
  );
}

// ── Typed names ──
// A student typed someone who wasn't on their class list. Connect the name to
// an account, in this class or any other, and that student is in the group.
function ConnectNames({ group, classes, here, grouped, fullName, connect, drop }) {
  const order = [here, ...Object.keys(classes).filter(c => c !== here).sort()].filter(c => classes[c]);
  return (
    <div className="cp-stack">
      {group.typed.map(name => (
        <div key={name} className="cp-row">
          <span><b>{name}</b> was typed in.</span>
          <select className="cp-in" style={{ width: 'auto', maxWidth: '100%', minHeight: 36, padding: '4px 8px', fontSize: 15 }} value="" aria-label={`Connect ${name} to a student`}
            onChange={e => connect(group, name, e.target.value)}>
            <option value="" disabled>Connect to…</option>
            {order.map(c => (
              <optgroup key={c} label={c}>
                {[...classes[c]].sort((a, b) => fullName(a).localeCompare(fullName(b))).map(u => (
                  <option key={u} value={u} disabled={!!grouped[u]}>{fullName(u)}{grouped[u] ? `, in ${grouped[u]}` : ''}</option>
                ))}
              </optgroup>
            ))}
          </select>
          <button type="button" className="cp-link" aria-label={`Remove ${name}`} onClick={() => drop(group, name)}>Remove</button>
        </div>
      ))}
    </div>
  );
}

// ── The tab ──
export default function CpAdmin() {
  const { user } = useAuth();
  const roster = useRoster();
  const settings = useCpSettings();
  const groups = useLiveRows(CP.groups, ALL);
  const lists = useLiveRows(CP.lists, ALL);
  const workRows = useLiveRows(CP.work, ALL);
  const noteRows = useLiveRows(CP.notes, ALL);
  const answerRows = useLiveRows(CP.answers, ALL);
  const sharedRows = useLiveRows(CP.groupWork, ALL);
  const markRows = useLiveRows(CP.marks, ALL);
  const [picked, setPicked] = useState(null);
  const [openStudent, setOpenStudent] = useState(null);   // { uid, groupId }
  const [error, setError] = useState(null);

  async function run(what, fn) {
    try { setError(null); await fn(); return true; }
    catch (err) {
      console.error(`${what} failed:`, err);
      setError(err.code === 'permission-denied'
        ? `${what} was blocked by Firestore permissions. The security rules need the Defend 2040 block added.`
        : `${what} failed: ${err.message}`);
      return false;
    }
  }

  const classes = useMemo(() => {
    const out = {};
    for (const [uid, row] of Object.entries(roster)) (out[classKeyOf(row)] ??= []).push(uid);
    return out;
  }, [roster]);
  const classNames = Object.keys(classes).sort();
  const s = settings.data;

  // Who a set of classes covers: everyone on the roster for them, and anyone
  // from another class who is in one of their groups.
  const uidsFor = useCallback((names) => [...new Set(names.flatMap(c => [
    ...(classes[c] ?? []), ...groups.rows.filter(g => !g.preview && g.classKey === c).flatMap(g => g.memberUids),
  ]))], [classes, groups.rows]);

  // Students join classes and groups change, so what was saved falls behind.
  // Bring it back in line whenever this tab can see a gap. The short wait lets
  // the two halves of a student's change arrive before either is judged.
  useEffect(() => {
    if (!s || !groups.ready || !Object.keys(classes).length) return;
    const t = setTimeout(() => {
      const fix = {};
      for (const [names, uids] of [['openClasses', 'openUids'], ['defendClasses', 'defendUids']]) {
        const want = uidsFor(s[names] ?? []);
        if (!sameSet(want, s[uids] ?? [])) fix[uids] = want;
      }
      const batch = writeBatch(db);
      let any = Object.keys(fix).length > 0;
      if (any) batch.set(settingsRef(), fix, { merge: true });
      for (const l of lists.rows) {
        const want = listFor(l.classKey, classes[l.classKey] ?? [], roster, groups.rows, l);
        const change = {};
        if (!sameSet(want.uids, l.uids ?? [])) change.uids = want.uids;
        if (!sameMap(want.names, l.names)) change.names = want.names;
        for (const u of new Set([...Object.keys(want.taken), ...Object.keys(l.taken ?? {})])) {
          if (want.taken[u] !== l.taken?.[u]) change[`taken.${u}`] = want.taken[u] ?? deleteField();
        }
        if (Object.keys(change).length) { any = true; batch.update(doc(db, CP.lists, l.id), change); }
      }
      if (any) batch.commit().catch(err => console.warn('Defend 2040 resync failed', err.code));
    }, RESYNC_MS);
    return () => clearTimeout(t);
  }, [s, classes, roster, groups.ready, groups.rows, lists.rows, uidsFor]);

  if (!settings.ready || !groups.ready) return <p className="text-sm" style={{ color: 'var(--pg-dim)' }}>Loading Defend 2040…</p>;
  if (settings.denied || groups.denied) {
    return <div className="cp"><div className="cp-card cp-stack"><h2>Defend 2040 isn’t switched on yet</h2>
      <p>Firestore is refusing this page because its security rules don’t have the Defend 2040 block. Paste it in, publish, then reload.</p></div></div>;
  }

  const toggle = (what, names, uids, name, on) => {
    const next = on ? [...new Set([...(s?.[names] ?? []), name])] : (s?.[names] ?? []).filter(c => c !== name);
    return run(what, () => setDoc(settingsRef(), { [names]: next, [uids]: uidsFor(next) }, { merge: true }));
  };

  const shown = classes[picked] ? picked : (classNames.find(c => (s?.openClasses ?? []).includes(c)) ?? classNames[0]);
  const list = lists.rows.find(l => l.id === listIdOf(shown ?? ''));
  const listOf = (uid) => lists.rows.find(l => l.uids?.includes(uid));
  const firstName = (uid) => listOf(uid)?.labels?.[uid] || first(roster, uid);
  const fullName = (uid, g) => nameFor(roster, uid, g?.names?.[uid] ?? `Student ${uid.slice(0, 5)}`);
  const classGroups = groups.rows.filter(g => !g.preview && g.classKey === shown).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  const grouped = Object.fromEntries(groups.rows.filter(g => !g.preview).flatMap(g => g.memberUids.map(u => [u, g.name])));
  const toConnect = (c) => groups.rows.filter(g => !g.preview && g.classKey === c).reduce((n, g) => n + (g.typed?.length ?? 0), 0);
  const loose = (classes[shown] ?? []).filter(u => !grouped[u]).sort((a, b) => fullName(a).localeCompare(fullName(b)));
  const practice = groups.rows.find(g => g.preview && g.memberUids.includes(user.uid));

  const data = {
    work: Object.fromEntries(workRows.rows.map(r => [r.id, r])),
    marks: Object.fromEntries(markRows.rows.map(r => [r.id, r])),
    notes: noteRows.rows, answers: answerRows.rows,
  };
  const sharedOf = Object.fromEntries(sharedRows.rows.map(r => [r.id, r]));

  const nextNames = (n) => {
    const used = new Set(classGroups.map(g => g.name));
    const out = [];
    for (let i = 1; out.length < n; i++) if (!used.has(`Group ${i}`)) out.push(`Group ${i}`);
    return out;
  };
  const makeGroups = () => run('Making groups', () => {
    const batch = writeBatch(db);
    const made = splitIntoGroups(loose);
    const names = nextNames(made.length);
    made.forEach((uids, i) => batch.set(groupRef(newId()), {
      name: names[i], classKey: shown, memberUids: uids, names: Object.fromEntries(uids.map(u => [u, firstName(u)])), countries: {},
    }));
    return batch.commit();
  });
  const addEmpty = () => run('Adding a group', () => setDoc(groupRef(newId()), { name: nextNames(1)[0], classKey: shown, memberUids: [], names: {}, countries: {} }));
  // Moving someone gives up their country, so the new group stays one each.
  const move = (uid, from, to) => run('Moving the student', () => {
    const batch = writeBatch(db);
    if (from) {
      const c = countryOf(from, uid);
      batch.update(groupRef(from.id), { memberUids: from.memberUids.filter(u => u !== uid), [`names.${uid}`]: deleteField(), ...(c ? { [`countries.${c}`]: null } : {}) });
    }
    if (to) batch.update(groupRef(to.id), { memberUids: [...to.memberUids, uid], [`names.${uid}`]: firstName(uid) });
    return batch.commit();
  });
  const setCountry = (g, uid, c) => run('Changing the country', () => {
    const had = countryOf(g, uid);
    const batch = writeBatch(db);
    batch.update(groupRef(g.id), { ...(had ? { [`countries.${had}`]: null } : {}), ...(c ? { [`countries.${c}`]: uid } : {}) });
    return batch.commit();
  });
  const removeGroup = (g) => {
    if (g.memberUids.length && !confirm(`Remove ${g.name}? Its students go back to the list without a group. What they've written is kept.`)) return;
    run('Removing the group', () => { const b = writeBatch(db); b.delete(groupRef(g.id)); return b.commit(); });
  };
  const makePractice = () => run('Making your practice group', () => {
    const fake = { russia: 'practice-russia', usa: 'practice-usa', eu: 'practice-eu', canada: 'practice-canada' };
    return setDoc(groupRef(`practice_${user.uid}`), {
      preview: true, name: 'Practice group', classKey: '', memberUids: [user.uid, ...Object.values(fake)],
      names: { [user.uid]: 'You', ...Object.fromEntries(Object.entries(fake).map(([c, u]) => [u, `Student ${COUNTRIES[c].name}`])) },
      countries: { china: user.uid, ...fake },
    });
  });
  const showAll = (released) => {
    const uids = classGroups.flatMap(g => g.memberUids).filter(u => data.marks[u]);
    return run('Changing who can see marks', () => {
      const batch = writeBatch(db);
      for (const u of uids) batch.update(doc(db, CP.marks, u), { released });
      return batch.commit();
    });
  };

  const letThemMake = (on) => run('Letting students make groups', () =>
    setDoc(listRef(shown), { ...listFor(shown, classes[shown] ?? [], roster, groups.rows, list), open: on }, { merge: true }));
  // Two students with one first name look the same on the list, so the teacher can tell them apart.
  const sharedNames = (() => {
    const by = {};
    for (const u of classes[shown] ?? []) (by[first(roster, u).toLowerCase()] ??= []).push(u);
    return Object.values(by).filter(us => us.length > 1).flat();
  })();
  const relabel = (uid, text) => {
    const label = text.trim();
    if (label === (list?.labels?.[uid] ?? '')) return;
    const name = label || first(roster, uid);
    return run('Changing the name on the list', () => {
      const batch = writeBatch(db);
      batch.update(listRef(shown), { [`labels.${uid}`]: label || deleteField(), [`names.${uid}`]: name });
      for (const g of groups.rows.filter(x => !x.preview && x.memberUids.includes(uid))) batch.update(groupRef(g.id), { [`names.${uid}`]: name });
      return batch.commit();
    });
  };
  // The name's place becomes the student's. Opening the project to someone
  // from another class goes in the same write, so they can start at once.
  const connect = (g, name, uid) => run('Connecting the name', () => {
    const batch = writeBatch(db);
    batch.update(groupRef(g.id), { typed: arrayRemove(name), memberUids: arrayUnion(uid), [`names.${uid}`]: firstName(uid) });
    const home = listOf(uid);
    if (home) batch.update(doc(db, CP.lists, home.id), { [`taken.${uid}`]: g.id });
    const opens = { ...((s?.openClasses ?? []).includes(g.classKey) && { openUids: arrayUnion(uid) }), ...((s?.defendClasses ?? []).includes(g.classKey) && { defendUids: arrayUnion(uid) }) };
    if (Object.keys(opens).length) batch.set(settingsRef(), opens, { merge: true });
    return batch.commit();
  });
  const dropTyped = (g, name) => run('Removing the name', () => { const b = writeBatch(db); b.update(groupRef(g.id), { typed: arrayRemove(name) }); return b.commit(); });

  const opened = openStudent && groups.rows.find(g => g.id === openStudent.groupId);
  const classOpen = (s?.openClasses ?? []).includes(shown), classDefends = (s?.defendClasses ?? []).includes(shown);
  const markedHere = classGroups.flatMap(g => g.memberUids).filter(u => data.marks[u]);

  return (
    <div className="cp cp-stack">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div><h1 style={{ fontSize: 24 }}>Defend 2040</h1><p className="cp-mut">Read, map, prepare, defend. One country each, in groups of two to five. Everyone answers four questions.</p></div>
        {practice
          ? <Link to="/teacher/country-project" className="cp-btn s" style={{ display: 'inline-flex', alignItems: 'center' }}>Try it as a student</Link>
          : <button type="button" className="cp-btn s" onClick={makePractice}>Make a practice group to try it</button>}
      </div>
      {error && <p role="alert" style={{ color: 'var(--cp-bad)' }}>{error}</p>}
      {!classNames.length && <p>No classes yet. They come from Desk’s roster.</p>}
      {classNames.length > 0 && (
        <>
          <div className="cp-row" role="group" aria-label="Class">
            {classNames.map(c => <button key={c} type="button" className="cp-filter" aria-pressed={c === shown} onClick={() => setPicked(c)}>{c}{toConnect(c) ? `, ${toConnect(c)} to connect` : ''}</button>)}
          </div>
          <section className="cp-card cp-stack">
            <h2>What’s open for {shown}</h2>
            <label className="cp-row"><input type="checkbox" checked={classOpen} onChange={e => toggle('Opening the project', 'openClasses', 'openUids', shown, e.target.checked)} />
              <span>Read, map and prepare</span></label>
            <label className="cp-row"><input type="checkbox" checked={classDefends} onChange={e => toggle('Opening the defence', 'defendClasses', 'defendUids', shown, e.target.checked)} />
              <span>Defend, for the days they’re speaking</span></label>
            <label className="cp-row"><input type="checkbox" checked={classOpen && !!list?.open} disabled={!classOpen || lists.denied} onChange={e => letThemMake(e.target.checked)} />
              <span>Students make their own groups</span></label>
            {lists.denied && <p className="cp-mut">To let students make groups, paste the newer Defend 2040 rules into Firebase, publish, then reload.</p>}
            {classOpen && list?.open && <p className="cp-mut">One student makes the group and adds others by first name. If they type a name instead, it shows up below for you to connect to a student in any class.</p>}
            {classOpen && list?.open && sharedNames.length > 0 && (
              <div className="cp-stack">
                <p>These students share a first name. Add a last initial so their classmates can tell them apart.</p>
                <div className="cp-row">
                  {sharedNames.map(u => (
                    <label key={u} className="cp-row"><span>{fullName(u)}</span>
                      <input key={list.labels?.[u] ?? ''} type="text" className="cp-in" style={{ width: 130, minHeight: 36, padding: '4px 8px' }} maxLength={20} aria-label={`Name students see for ${fullName(u)}`}
                        placeholder={first(roster, u)} defaultValue={list.labels?.[u] ?? ''} onBlur={e => relabel(u, e.target.value)} /></label>
                  ))}
                </div>
              </div>
            )}
            <p className="cp-mut">Turn the project or the defence off and students can still read what they wrote, but not change it. The project only shows on a student’s dashboard while one of these is on.</p>
          </section>

          <section className="cp-stack">
            <div className="cp-row">
              <h2 style={{ marginRight: 'auto' }}>Groups</h2>
              {loose.length > 0 && <button type="button" className="cp-btn s p" onClick={makeGroups}>Put {loose.length} {loose.length === 1 ? 'student' : 'students'} into groups</button>}
              <button type="button" className="cp-btn s" onClick={addEmpty}>Add an empty group</button>
              {markedHere.length > 0 && (markedHere.every(u => data.marks[u].released)
                ? <button type="button" className="cp-btn s" onClick={() => showAll(false)}>Hide all marks</button>
                : <button type="button" className="cp-btn s" onClick={() => showAll(true)}>Show all saved marks to students</button>)}
            </div>
            {loose.length > 0 && (
              <div className="cp-card">
                <span className="cp-lab">Not in a group</span>
                <div className="cp-row">
                  {loose.map(u => (
                    <label key={u} className="cp-row"><span>{fullName(u)}</span>
                      <select className="cp-in" style={{ width: 'auto', minHeight: 36, padding: '4px 8px' }} value="" aria-label={`Add ${fullName(u)} to a group`}
                        onChange={e => move(u, null, classGroups.find(g => g.id === e.target.value))}>
                        <option value="" disabled>Add to…</option>
                        {classGroups.filter(g => !isFull(g)).map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                      </select></label>
                  ))}
                </div>
              </div>
            )}
            {classGroups.map(g => {
              const others = (uid) => speakers(g).filter(p => p.uid !== uid);
              return (
                <div key={g.id} className="cp-card cp-stack" style={{ overflowX: 'auto' }}>
                  <div className="cp-row"><h3 style={{ marginRight: 'auto' }}>{g.name}</h3><button type="button" className="cp-link" onClick={() => removeGroup(g)}>Remove group</button></div>
                  {g.typed?.length > 0 && <ConnectNames group={g} classes={classes} here={shown} grouped={grouped} fullName={fullName} connect={connect} drop={dropTyped} />}
                  {g.memberUids.length > 0 && (
                    <table className="w-full" style={{ fontSize: 15, minWidth: 680 }}>
                      <thead><tr className="cp-mut" style={{ textAlign: 'left' }}><th>Student</th><th>Country</th><th>Map</th><th>Questions</th><th>Asked others</th><th>Was asked</th><th>Mark</th><th>Group</th></tr></thead>
                      <tbody>
                        {[...g.memberUids].sort((a, b) => fullName(a, g).localeCompare(fullName(b, g))).map(u => {
                          const c = countryOf(g, u);
                          const w = c ? readWork(data.work[`${u}_${c}`], ARTICLES[c]) : null;
                          const total = marksTotal(data.marks[u]);
                          const sel = { width: 'auto', minHeight: 36, padding: '4px 8px', fontSize: 15 };
                          return (
                            <tr key={u} style={{ borderTop: '1px solid var(--pg-border)' }}>
                              <td style={{ padding: '6px 8px 6px 0' }}><button type="button" className="underline font-semibold" style={{ minHeight: 36, textAlign: 'left' }} onClick={() => setOpenStudent({ uid: u, groupId: g.id })}>{fullName(u, g)}</button>
                                {roster[u] && classKeyOf(roster[u]) !== g.classKey && <span className="cp-mut" style={{ display: 'block' }}>From {classKeyOf(roster[u])}</span>}</td>
                              <td><select className="cp-in" style={sel} aria-label={`Country for ${fullName(u, g)}`} value={c ?? ''} onChange={e => setCountry(g, u, e.target.value)}>
                                <option value="">None</option>
                                {COUNTRY_IDS.filter(k => !g.countries?.[k] || g.countries[k] === u).map(k => <option key={k} value={k}>{COUNTRIES[k].name}</option>)}
                              </select></td>
                              <td>{w ? `${placedCount(w)} of ${w.swings.length}` : ''}</td>
                              <td>{w ? `${questionCount(w, others(u).map(o => o.country))} of ${others(u).length * 2}${extraCount(w, others(u).map(o => o.country)) ? `, ${extraCount(w, others(u).map(o => o.country))} extra` : ''}` : ''}</td>
                              <td>{c ? `${data.answers.filter(a => a.groupId === g.id && a.asker === u && answerDone(a)).length} of ${others(u).length}` : ''}</td>
                              <td>{c ? `${askedCount(data.answers.filter(a => a.groupId === g.id && a.speaker === u))} of ${QUESTIONS_EACH}` : ''}</td>
                              <td>{total ? `${total.got}/${total.out}${data.marks[u].released ? '' : ', hidden'}` : ''}</td>
                              <td><select className="cp-in" style={sel} aria-label={`Group for ${fullName(u, g)}`} value={g.id} onChange={e => move(u, g, classGroups.find(x => x.id === e.target.value))}>
                                {classGroups.filter(x => x.id === g.id || !isFull(x)).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                                <option value="">No group</option>
                              </select></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                  {g.memberUids.length > 0 && <details><summary className="cp-sum">Spectrum and debates</summary><GroupRecord group={g} shared={sharedOf[g.id]} /></details>}
                </div>
              );
            })}
          </section>
        </>
      )}
      {opened && <StudentDetail key={openStudent.uid} uid={openStudent.uid} name={fullName(openStudent.uid, opened)} group={opened} data={data} run={run} onClose={() => setOpenStudent(null)} />}
    </div>
  );
}
