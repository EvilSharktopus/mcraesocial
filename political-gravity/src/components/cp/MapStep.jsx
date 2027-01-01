// src/components/cp/MapStep.jsx
import { useState } from 'react';
import CpMap from './CpMap';
import { Evidence, Line, Slide, Tag } from './bits';

export default function MapStep({ country, work, edit, notes, canWrite, toast }) {
  const [active, setActive] = useState(() => Math.max(0, work.swings.findIndex(s => !(s.e && s.p))));
  const setSwing = (i, patch) => edit(w => ({ swings: w.swings.map((s, k) => (k === i ? { ...s, ...patch } : s)) }));
  const place = (key, axis, v) => (key === 'position'
    ? edit(w => ({ position: { ...w.position, [axis]: v } }))
    : setSwing(key, { [axis]: v }));
  return (
    <div className="cp-duo">
      <div className="cp-card cp-map">
        <CpMap country={country} swings={work.swings} position={work.position} active={active}
          onPlace={canWrite ? place : undefined} onPick={k => { if (k !== 'position') setActive(k); }} />
      </div>
      <div className="cp-stack">
        {work.swings.map((s, i) => {
          const left = notes.filter(n => !s.ev.includes(n.id)).sort((a, b) => (b.purpose === 'history') - (a.purpose === 'history'));
          return (
            <section key={i} className={`cp-card cp-stack${active === i ? ' on' : ''}`} aria-label={`Swing ${i + 1}`}>
              <div style={{ display: 'grid', gridTemplateColumns: '84px minmax(0, 1fr)', gap: 10 }}>
                <Line label="Year" numeric maxLength={4} value={s.year} disabled={!canWrite} onChange={v => setSwing(i, { year: v.replace(/\D/g, '') })} />
                <Line label="Swing" maxLength={60} value={s.name} disabled={!canWrite} onChange={v => setSwing(i, { name: v })} />
              </div>
              <div className="cp-two">
                <Slide label="Economic" value={s.e} disabled={!canWrite} onChange={v => setSwing(i, { e: v })} />
                <Slide label="Political" political value={s.p} disabled={!canWrite} onChange={v => setSwing(i, { p: v })} />
              </div>
              <div>
                <Evidence ids={s.ev} notes={notes} onRemove={canWrite ? id => setSwing(i, { ev: s.ev.filter(x => x !== id) }) : null} />
              </div>
              {canWrite && (active === i ? (
                <div>
                  <span className="cp-lab">Add evidence from your notes</span>
                  {left.map(n => (
                    <button key={n.id} type="button" className="cp-pick"
                      onClick={() => { setSwing(i, { ev: [...s.ev, n.id] }); toast(`Added to ${s.name || s.year}.`); }}>
                      <Tag purpose={n.purpose} /> “{n.quote}”
                    </button>
                  ))}
                  {!left.length && <p className="cp-mut">{notes.length ? 'Every note is used.' : 'You have no notes yet.'} Save more in the article.</p>}
                </div>
              ) : (
                <button type="button" className="cp-btn s" onClick={() => setActive(i)}>{s.ev.length ? 'Add more evidence' : 'Add evidence'}</button>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
