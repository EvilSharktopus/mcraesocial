// src/components/cp/bits.jsx
// Small pieces the four steps share.
import { useId } from 'react';
import { NO_POSITION, positionLabel } from '../../data/readings';
import { PURPOSES } from '../../data/cp';

export function Area({ label, value, onChange, rows = 2, placeholder, disabled, onBlur }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="cp-lab">{label}</label>
      <textarea id={id} className="cp-in" rows={rows} value={value ?? ''} placeholder={placeholder} disabled={disabled}
        onChange={e => onChange(e.target.value)} onBlur={onBlur} />
    </div>
  );
}

export function Line({ label, value, onChange, maxLength, numeric, disabled }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="cp-lab">{label}</label>
      <input id={id} type="text" className="cp-in" value={value ?? ''} maxLength={maxLength} disabled={disabled}
        inputMode={numeric ? 'numeric' : undefined} onChange={e => onChange(e.target.value)} />
    </div>
  );
}

export function Slide({ label, value, onChange, political, disabled }) {
  const id = useId();
  const v = value || 0;
  return (
    <div className={`cp-slide${v ? '' : ' z'}`} style={political ? { '--c': 'var(--cp-pol)' } : undefined}>
      <div className="cp-lab"><label htmlFor={id}>{label}</label><output htmlFor={id}>{positionLabel(v) ?? NO_POSITION}</output></div>
      <input id={id} type="range" min="-100" max="100" value={v} disabled={disabled} onChange={e => onChange(Number(e.target.value))} />
      <div className="cp-ends"><span>Left</span><span>Right</span></div>
    </div>
  );
}

export function Choices({ label, options, isOn, onPick, disabled }) {
  return (
    <div role="group" aria-label={label}>
      <span className="cp-lab">{label}</span>
      <div className="cp-row">
        {options.map(o => (
          <button key={o} type="button" className="cp-btn s" aria-pressed={isOn(o)} disabled={disabled} onClick={() => onPick(o)}>{o}</button>
        ))}
      </div>
    </div>
  );
}

export const Tag = ({ purpose }) => <span className={`cp-tag cp-${purpose}`}>{PURPOSES[purpose]}</span>;

/** The notes attached to a swing or the 2040 position. */
export function Evidence({ ids, notes, onRemove }) {
  return ids.map(id => notes.find(n => n.id === id)).filter(Boolean).map(n => (
    <div key={n.id} className={`cp-ev cp-${n.purpose}`}>
      <span>“{n.quote}”</span>
      {onRemove && <button type="button" onClick={() => onRemove(n.id)} aria-label="Remove this evidence">×</button>}
    </div>
  ));
}
