// src/components/cp/PrepareStep.jsx
import { IDEOLOGIES } from '../../data/finalProject';
import { COUNTRIES, COUNTRY_IDS, DIRECTIONS, seatsUsed, shareNote, speakers } from '../../data/cp';
import { Area, Choices, Evidence, Slide } from './bits';

const MAX_EXTRA = 5;

export default function PrepareStep({ country, group, work, edit, notes, canWrite, onPrint }) {
  const pos = work.position;
  const the = COUNTRIES[country].the;
  const set = (patch) => edit(w => ({ position: { ...w.position, ...patch } }));
  const ask = (c, which, v) => edit(w => ({ questions: { ...w.questions, [c]: { ...w.questions[c], [which]: v } } }));
  const more = (c, list) => ask(c, 'more', list);
  const share = shareNote(seatsUsed(group));
  const who = Object.fromEntries(speakers(group).map(s => [s.country, s.name]));
  const off = !canWrite;
  return (
    <div className="cp-stack">
      <section className="cp-card cp-stack">
        <h2>Your 2040 position</h2>
        <Area label={`Where is ${the} heading by 2040?`} rows={3} placeholder={`By 2040 ${the} will...`} value={pos.text} disabled={off} onChange={v => set({ text: v })} />
        <div className="cp-two">
          <Slide label="Economic in 2040" value={pos.e} disabled={off} onChange={v => set({ e: v })} />
          <Slide label="Political in 2040" political value={pos.p} disabled={off} onChange={v => set({ p: v })} />
        </div>
        <Choices label="Which ideologies are behind it?" options={IDEOLOGIES} disabled={off} isOn={o => pos.ideologies.includes(o)}
          onPick={o => set({ ideologies: pos.ideologies.includes(o) ? pos.ideologies.filter(x => x !== o) : [...pos.ideologies, o] })} />
        <Area label={`Which group in ${the} gains the most from this future, and why?`} value={pos.gain} disabled={off} onChange={v => set({ gain: v })} />
        <Area label="Which group loses the most, and what could they do to stop it?" value={pos.lose} disabled={off} onChange={v => set({ lose: v })} />
        <Choices label="Is it a good direction?" options={DIRECTIONS} disabled={off} isOn={o => pos.good === o} onPick={o => set({ good: pos.good === o ? '' : o })} />
        <Area label="Why?" value={pos.why} disabled={off} onChange={v => set({ why: v })} />
        <div>
          <span className="cp-lab">Evidence</span>
          <Evidence ids={pos.ev} notes={notes} onRemove={canWrite ? id => set({ ev: pos.ev.filter(x => x !== id) }) : null} />
          {!pos.ev.some(id => notes.some(n => n.id === id)) && <p className="cp-mut">Choose “Use here” on one of your notes.</p>}
        </div>
      </section>

      <section className="cp-card cp-stack">
        <h2>Your questions</h2>
        <p className="cp-mut">Go after the weak spot. If someone asks yours first, use the backup.</p>
        {share && <p>{share} Add yours here.</p>}
        {COUNTRY_IDS.filter(c => c !== country && (who[c] || group.memberUids.length > speakers(group).length)).map(c => (
          <div key={c}>
            <h3 style={{ marginBottom: 8 }}>{who[c] ? `${who[c]}, ${COUNTRIES[c].name}` : COUNTRIES[c].name}</h3>
            <div className="cp-two">
              <Area label="Main question" value={work.questions[c]?.main} disabled={off} onChange={v => ask(c, 'main', v)} />
              <Area label="Backup" value={work.questions[c]?.backup} disabled={off} onChange={v => ask(c, 'backup', v)} />
              {(work.questions[c]?.more ?? []).map((q, i, all) => (
                <div key={i}>
                  <Area label={`Extra question ${i + 1}`} value={q} disabled={off} onChange={v => more(c, all.map((x, n) => (n === i ? v : x)))} />
                  {canWrite && <button type="button" className="cp-link" onClick={() => more(c, all.filter((_, n) => n !== i))}>Remove</button>}
                </div>
              ))}
            </div>
            {canWrite && (work.questions[c]?.more ?? []).length < MAX_EXTRA && (
              <button type="button" className="cp-btn s" style={{ marginTop: 10 }} onClick={() => more(c, [...(work.questions[c]?.more ?? []), ''])}>
                Add a question for {who[c] ?? COUNTRIES[c].the}</button>
            )}
          </div>
        ))}
      </section>

      <section className="cp-card cp-stack">
        <h2>Your map, on paper</h2>
        <p>It’s the one thing you can hold when you defend. It prints your map without your notes.</p>
        <button type="button" className="cp-btn" onClick={onPrint}>Print my map</button>
      </section>
    </div>
  );
}
