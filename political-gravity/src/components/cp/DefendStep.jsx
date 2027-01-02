// src/components/cp/DefendStep.jsx
//
// The defence. One person speaks with their printed map; everyone else asks
// questions and writes down what they said. Each speaker answers four, so in
// a smaller group someone asks more than one. The speaker says whether each
// record is fair from their own account. Then the whole group places the
// countries in 2040 and debates the two rules, on one shared record.
import { useEffect, useRef, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { NO_POSITION, positionLabel } from '../../data/readings';
import {
  COUNTRIES, CP, QUESTIONS_EACH, RULES, RULE_IDS, answerDone, answerId, askedCount, exchanges, ruleResult, shareNote, speakers,
} from '../../data/cp';
import { SAVE_TEXT, useAutosave, useLiveDoc } from '../../hooks/useCp';
import { Area } from './bits';

const pickAnswer = (a) => ({ question: a?.question ?? '', answer: a?.answer ?? '', more: a?.more ?? [], rating: a?.rating ?? 0, why: a?.why ?? '', link: a?.link ?? '' });
// The part the speaker agrees to. Changing any of it asks them again.
const SAID = ['question', 'answer', 'more'];
const sameSaid = (a, b) => SAID.every(k => JSON.stringify(a[k]) === JSON.stringify(b[k]));
const MAX_MORE = 5;

// One question and what was said. `ready` is what they wrote while preparing.
function Exchange({ x, name, label, ready, off, onChange, onRemove }) {
  return (
    <div className="cp-stack">
      {ready.length > 0 && (
        <div className="cp-row">
          {ready.map(q => (
            <button key={q.label} type="button" className="cp-btn s" aria-pressed={x.question === q.text} disabled={off}
              onClick={() => onChange({ question: q.text })}>{q.label}: {q.text}</button>
          ))}
        </div>
      )}
      <Area label={label} value={x.question} disabled={off} onChange={v => onChange({ question: v })} />
      <Area label={`What ${name} said`} rows={3} placeholder="Their answer in your words" value={x.answer} disabled={off} onChange={v => onChange({ answer: v })} />
      {onRemove && !off && <button type="button" className="cp-link" style={{ alignSelf: 'flex-start' }} onClick={onRemove}>Remove this question</button>}
    </div>
  );
}

// ── Asking ──
function AnswerForm({ gid, uid, speaker, country, mine, saved, canWrite, share }) {
  const id = answerId(gid, uid, speaker.uid);
  const exists = useRef(!!saved);
  useEffect(() => { if (saved) exists.current = true; }, [saved]);
  const { fields: f, edit, state } = useAutosave({
    initial: pickAnswer(saved),
    savedAt: saved?.updatedAt?.toMillis?.() ?? 0,
    draftKey: `pg-cp-answer:${id}`,
    canWrite,
    // A changed question or answer needs the speaker to agree to it again.
    save: async (changed) => {
      const again = !exists.current || SAID.some(k => k in changed);
      await setDoc(doc(db, CP.answers, id), {
        groupId: gid, asker: uid, speaker: speaker.uid, askerCountry: country, speakerCountry: speaker.country,
        ...changed, ...(again ? { verdict: '' } : {}), updatedAt: serverTimestamp(),
      }, { merge: true });
      exists.current = true;
    },
  });
  const name = speaker.name;
  const ready = [['Main', mine?.main], ['Backup', mine?.backup], ...(mine?.more ?? []).map((q, i) => [`Extra ${i + 1}`, q])]
    .filter(([, text]) => text?.trim()).map(([label, text]) => ({ label, text }));
  // A prepared question already used in another box isn't offered twice.
  const all = [f, ...f.more];
  const readyFor = (x) => ready.filter(q => q.text === x.question || !all.some(y => y.question === q.text));
  const setMore = (i, patch) => edit(now => ({ more: now.more.map((x, n) => (n === i ? { ...x, ...patch } : x)) }));
  const off = !canWrite;
  const verdict = sameSaid(pickAnswer(saved), f) ? saved?.verdict : '';
  return (
    <section className="cp-card cp-stack">
      <h2>Your {f.more.length ? 'questions' : 'question'} for {name}</h2>
      {share && <p className="cp-mut">{share}</p>}
      {!ready.length && <p className="cp-mut">You didn’t prepare one for this country, so write one now.</p>}
      <Exchange x={f} name={name} label="The question you asked" ready={readyFor(f)} off={off} onChange={edit} />
      {f.more.map((x, i) => (
        <div key={i} className="cp-saying">
          <Exchange x={x} name={name} label={`Question ${i + 2}`} ready={readyFor(x)} off={off} onChange={patch => setMore(i, patch)}
            onRemove={() => edit(now => ({ more: now.more.filter((_, n) => n !== i) }))} />
        </div>
      ))}
      {!off && f.more.length < MAX_MORE && (
        <button type="button" className="cp-btn s" style={{ alignSelf: 'flex-start' }}
          onClick={() => edit(now => ({ more: [...now.more, { question: '', answer: '' }] }))}>Ask another question</button>
      )}
      <div role="group" aria-label={`How likely is ${name}’s 2040?`}>
        <span className="cp-lab">How likely is {name}’s 2040?</span>
        <div className="cp-rate">
          {[1, 2, 3, 4, 5].map(n => (
            <button key={n} type="button" className="cp-btn" aria-pressed={f.rating === n} disabled={off} onClick={() => edit({ rating: n })}>{n}</button>
          ))}
        </div>
        <div className="cp-ends" style={{ marginTop: 4 }}><span>Unlikely</span><span>Very likely</span></div>
      </div>
      <div className="cp-two">
        <Area label="Why that rating?" value={f.why} disabled={off} onChange={v => edit({ why: v })} />
        <Area label={`Link it to ${COUNTRIES[country].the}`} value={f.link} disabled={off} onChange={v => edit({ link: v })} />
      </div>
      <p role="status" style={{ color: verdict === 'fair' ? 'var(--cp-ok)' : verdict === 'fix' ? 'var(--cp-bad)' : undefined }}>
        {verdict === 'fair' ? `${name} agreed this is fair.`
          : verdict === 'fix' ? `${name} says this isn’t what they said. Fix it with them.`
          : all.some(x => x.answer.trim()) ? `Read it back to ${name}. They agree to it on their own laptop.` : ''}
      </p>
      <p className="cp-mut" role="status">{SAVE_TEXT[state]}</p>
    </section>
  );
}

// ── Being asked ──
function MyTurn({ others, records, canWrite, onPrint, run }) {
  const got = askedCount(records.filter(r => others.some(o => o.uid === r.asker)));
  const say = (r, verdict) => run(() => setDoc(doc(db, CP.answers, r.id),
    { verdict: r.verdict === verdict ? '' : verdict, verdictAt: serverTimestamp() }, { merge: true }));
  return (
    <section className="cp-card cp-stack">
      <p className="cp-big">It’s your turn. Close your laptop and talk from your printed map.</p>
      <p>You answer {QUESTIONS_EACH} questions, and whoever asks writes down what you say. Then open your laptop again and check their records here.</p>
      <p role="status"><b>{got} of {QUESTIONS_EACH} questions written down so far.</b></p>
      <button type="button" className="cp-btn s" onClick={onPrint}>Print my map</button>
      {others.map(o => {
        const r = records.find(x => x.asker === o.uid);
        const said = exchanges(r);
        return (
          <div key={o.uid} className="cp-saying">
            <h3>{o.name}, {COUNTRIES[o.country].name}</h3>
            {said.some(x => x.answer?.trim()) ? (
              <div className="cp-stack" style={{ marginTop: 6 }}>
                {said.map((x, i) => (
                  <div key={i}>
                    <p><b>{x.question || 'No question written yet'}</b></p>
                    <p>{x.answer || <span className="cp-mut">Nothing written down yet.</span>}</p>
                  </div>
                ))}
                <div className="cp-row">
                  <button type="button" className="cp-btn s" aria-pressed={r.verdict === 'fair'} disabled={!canWrite} onClick={() => say(r, 'fair')}>That’s fair</button>
                  <button type="button" className="cp-btn s" aria-pressed={r.verdict === 'fix'} disabled={!canWrite} onClick={() => say(r, 'fix')}>That’s not what I said</button>
                </div>
              </div>
            ) : <p className="cp-mut">Nothing written down yet.</p>}
          </div>
        );
      })}
    </section>
  );
}

// ── The shared record ──
// A box more than one person can see. It follows what others write, except
// while this person is the one typing in it.
function LiveText({ value, onSave, ...rest }) {
  const [local, setLocal] = useState(null);
  const timer = useRef(null);
  const pending = useRef(null);
  const save = useRef(onSave);
  useEffect(() => { save.current = onSave; });
  const send = () => {
    clearTimeout(timer.current);
    if (pending.current !== null) { save.current(pending.current); pending.current = null; }
  };
  const sendRef = useRef(send);
  useEffect(() => { sendRef.current = send; });
  useEffect(() => () => sendRef.current(), []);
  return (
    <Area {...rest} value={local ?? value} onBlur={() => { send(); setLocal(null); }}
      onChange={v => {
        setLocal(v);
        pending.current = v;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => sendRef.current(), 700);
      }} />
  );
}

function Track({ axis, label, people, values, canWrite, onPlace }) {
  const ref = useRef(null);
  const [width, setWidth] = useState(500);
  const [held, setHeld] = useState(null);   // { country, v } while a chip is being dragged
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  const at = (c) => (held?.country === c ? held.v : values?.[c] || 0);

  // Chips that would overlap are lifted to the next row up.
  const lanes = [], lane = {};
  for (const { country } of [...people].sort((a, b) => (values?.[a.country] || 0) - (values?.[b.country] || 0))) {
    const x = (((values?.[country] || 0) + 100) / 200) * width;
    let n = 0;
    while (lanes[n] !== undefined && x - lanes[n] < 76) n++;
    lanes[n] = x;
    lane[country] = n;
  }

  function drag(e, country) {
    if (!canWrite) return;
    e.preventDefault();
    e.currentTarget.focus({ preventScroll: true });
    let v = null;
    const move = (ev) => {
      const r = ref.current.getBoundingClientRect();
      v = Math.max(-100, Math.min(100, Math.round(((ev.clientX - r.left) / r.width) * 200 - 100))) || 1;
      setHeld({ country, v });
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (v !== null) onPlace(axis, country, v);
      setHeld(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }
  function key(e, country) {
    const step = { ArrowLeft: -5, ArrowRight: 5 }[e.key];
    if (!step || !canWrite) return;
    e.preventDefault();
    onPlace(axis, country, Math.max(-100, Math.min(100, at(country) + step)) || step / 5);
  }
  return (
    <div>
      <h3>{label}</h3>
      <div className="cp-track" ref={ref} style={{ height: lanes.length * 46 + 44 }}>
        <i />
        {people.map(({ country: c }) => (
          <button key={c} type="button" role="slider" className={`cp-chip${at(c) ? '' : ' z'}`}
            aria-label={`${COUNTRIES[c].name}, ${label.toLowerCase()}`} aria-valuemin={-100} aria-valuemax={100} aria-valuenow={at(c)}
            aria-valuetext={positionLabel(at(c)) ?? NO_POSITION}
            style={{ '--h': `${lane[c] * 46 + 12}px`, left: `${(at(c) + 100) / 2}%`, bottom: lane[c] * 46 + 32 }}
            onPointerDown={e => drag(e, c)} onKeyDown={e => key(e, c)}>{COUNTRIES[c].name}</button>
        ))}
      </div>
      <div className="cp-ends" style={{ marginTop: 0 }}><span>Left</span><span>Right</span></div>
    </div>
  );
}

function SpectrumPart({ people, country, shared, put, canWrite }) {
  return (
    <>
      <section className="cp-card cp-stack">
        <h2>Where does each country sit in 2040?</h2>
        <p className="cp-mut">Agree as a group, then drag each country, or select it and use the arrow keys. Everyone in the group sees the same spectrum. Dashed means it isn’t placed yet.</p>
        {[['e', 'Economic'], ['p', 'Political']].map(([k, label]) => (
          <Track key={k} axis={k} label={label} people={people} values={shared?.spectrum?.[k]} canWrite={canWrite}
            onPlace={(axis, c, v) => put({ spectrum: { [axis]: { [c]: v } } })} />
        ))}
      </section>
      <section className="cp-card cp-stack">
        <h2>Your group’s reasons</h2>
        <p className="cp-mut">Each person writes the group’s reason for their own country.</p>
        {people.map(({ country: c, name }) => (
          <LiveText key={c} rows={1} label={`${COUNTRIES[c].name}, written by ${c === country ? 'you' : name}`} value={shared?.reasons?.[c]}
            disabled={!canWrite || c !== country} onSave={v => put({ reasons: { [c]: v } })} />
        ))}
      </section>
    </>
  );
}

const VOTES = [[1, 'Sign'], [-1, 'Refuse']];
function RulesPart({ people, country, shared, put, canWrite }) {
  return (
    <>
      <p className="cp-mut">Vote once as your country, debate the rule, then vote again. A rule passes only if every country in your group signs.</p>
      {RULE_IDS.map(id => {
        const votes = shared?.votes?.[id];
        return (
          <section key={id} className="cp-card cp-stack">
            <h2>{RULES[id].title}</h2>
            <p className="cp-rule">{RULES[id].text}</p>
            <LiveText label={`${COUNTRIES[country].name}’s case: sign or refuse, and why?`} value={shared?.cases?.[id]?.[country]}
              disabled={!canWrite} onSave={v => put({ cases: { [id]: { [country]: v } } })} />
            <div className="cp-votes">
              <span /><b>First vote</b><b>After the debate</b>
              {people.map(p => [
                <b key={p.country}>{COUNTRIES[p.country].name}</b>,
                ...['first', 'last'].map(round => (
                  <div key={`${p.country}-${round}`} className="cp-row" role="group"
                    aria-label={`${COUNTRIES[p.country].name}, ${round === 'first' ? 'first vote' : 'after the debate'}`}>
                    {p.country === country ? VOTES.map(([v, label]) => (
                      <button key={v} type="button" className="cp-btn s" disabled={!canWrite} aria-pressed={votes?.[round]?.[country] === v}
                        onClick={() => put({ votes: { [id]: { [round]: { [country]: votes?.[round]?.[country] === v ? 0 : v } } } })}>{label}</button>
                    )) : <span className={votes?.[round]?.[p.country] ? '' : 'cp-mut'}>{{ 1: 'Signs', '-1': 'Refuses' }[votes?.[round]?.[p.country]] ?? 'Not yet'}</span>}
                  </div>
                )),
              ])}
            </div>
            <p role="status"><b>{ruleResult(people, votes?.last)}</b></p>
            <LiveText label="Which argument changed a vote, or couldn’t be answered? One of you writes this for the group."
              value={shared?.moved?.[id]} disabled={!canWrite} onSave={v => put({ moved: { [id]: v } })} />
          </section>
        );
      })}
    </>
  );
}

export default function DefendStep({ group, uid, country, work, asked, heard, canWrite, onPrint, run }) {
  const people = speakers(group);
  const others = people.filter(p => p.uid !== uid);
  const [part, setPart] = useState('turns');
  const [turn, setTurn] = useState(people[0]?.country);
  const shared = useLiveDoc(CP.groupWork, group.id);
  const put = (patch) => run(() => setDoc(doc(db, CP.groupWork, group.id), { ...patch, updatedAt: serverTimestamp() }, { merge: true }));
  const speaker = people.find(p => p.country === turn) ?? people[0];
  const recordOf = (p) => asked.rows.find(a => a.speaker === p.uid);

  return (
    <div className="cp-stack">
      <div className="cp-row" role="group" aria-label="Parts of the defence">
        {[['turns', 'Turns'], ['spectrum', '2040 spectrum'], ['rules', 'AI and climate']].map(([k, label]) => (
          <button key={k} type="button" className="cp-btn" aria-pressed={part === k} onClick={() => setPart(k)}>{label}</button>
        ))}
      </div>
      {part === 'turns' && (
        <>
          <div className="cp-turns" role="group" aria-label="Who is speaking">
            {people.map(p => (
              <button key={p.country} type="button" className="cp-btn" aria-pressed={p === speaker} onClick={() => setTurn(p.country)}>
                <b>{p.uid === uid ? 'You' : p.name}</b>{COUNTRIES[p.country].name}{p.uid !== uid && answerDone(recordOf(p)) ? ', done' : ''}
              </button>
            ))}
          </div>
          {speaker.uid === uid
            ? <MyTurn others={others} records={heard.rows} canWrite={canWrite} onPrint={onPrint} run={run} />
            : asked.ready && (
              <AnswerForm key={speaker.uid} gid={group.id} uid={uid} speaker={speaker} country={country}
                mine={work.questions[speaker.country]} saved={recordOf(speaker)} canWrite={canWrite} share={shareNote(people.length)} />
            )}
        </>
      )}
      {part !== 'turns' && !shared.ready && <p className="cp-mut">Loading your group’s record…</p>}
      {part === 'spectrum' && shared.ready && <SpectrumPart people={people} country={country} shared={shared.data} put={put} canWrite={canWrite} />}
      {part === 'rules' && shared.ready && <RulesPart people={people} country={country} shared={shared.data} put={put} canWrite={canWrite} />}
    </div>
  );
}
