// src/components/cp/CpMap.jsx
//
// A country's swings on both spectrums, time running down the page, with the
// 2040 position at the foot of a dashed line. Every point can be dragged left
// or right, or moved with the arrow keys; dead centre means "not placed yet",
// as it does on every other spectrum in the app.
import { useEffect, useRef, useState } from 'react';
import { NO_POSITION, positionLabel } from '../../data/readings';

const Y0 = 1945, Y1 = 2040, TOP = 54, GAP = 44;
const AXES = [['e', 'Economic', 'var(--cp-pri)'], ['p', 'Political', 'var(--cp-pol)']];
const clamp = (v) => Math.max(-100, Math.min(100, v));
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trim()}…` : s);

/**
 * swings    [{ year, name, e, p }]
 * position  { e, p } for 2040
 * onPlace   (index | 'position', 'e' | 'p', value); leave out for a map nobody can move
 */
export default function CpMap({ country, swings, position, active = null, onPlace, onPick, width: fixed }) {
  const box = useRef(null);
  const svg = useRef(null);
  const [measured, setMeasured] = useState(fixed ?? 480);
  useEffect(() => {
    if (fixed || !box.current) return;
    const ro = new ResizeObserver(([entry]) => setMeasured(Math.max(260, Math.round(entry.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, [fixed]);

  const W = measured;
  const narrow = W < 490;
  const left = narrow ? 0 : fixed ? 230 : 172;
  const gap = narrow ? 12 : 18;
  const pw = (W - left - gap) / 2;
  const H = narrow ? 500 : 540;
  const x0 = { e: left, p: left + pw + gap };
  const X = (axis, v) => x0[axis] + 14 + ((v + 100) / 200) * (pw - 28);

  const points = swings
    .map((s, i) => ({ ...s, key: i, y: Number(s.year) || 0 }))
    .sort((a, b) => a.y - b.y);
  points.push({ year: '2040', name: 'Your 2040', ...position, key: 'position', y: Y1 });
  const ys = [];
  points.forEach((p, i) => {
    const at = TOP + ((Math.min(Y1, Math.max(Y0, p.y)) - Y0) / (Y1 - Y0)) * (H - TOP - 26);
    ys.push(i ? Math.max(at, ys[i - 1] + GAP) : at);
  });

  function drag(e, p, axis) {
    if (!onPlace) return;
    e.preventDefault();
    e.currentTarget.focus({ preventScroll: true });
    onPick?.(p.key);
    const startX = e.clientX;
    let moving = false;
    const move = (ev) => {
      if (!moving && Math.abs(ev.clientX - startX) < 3) return;
      moving = true;
      const r = svg.current.getBoundingClientRect();
      const u = ((ev.clientX - r.left) / r.width) * W;
      onPlace(p.key, axis, clamp(Math.round(((u - x0[axis] - 14) / (pw - 28)) * 200 - 100)) || 1);
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }
  function key(e, p, axis) {
    const step = { ArrowLeft: -5, ArrowRight: 5 }[e.key];
    if (!step || !onPlace) return;
    e.preventDefault();
    onPick?.(p.key);
    onPlace(p.key, axis, clamp((p[axis] || 0) + step) || step / 5);
  }

  return (
    <div ref={box}>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`${country} on the economic and political spectrums to 2040`}>
        {!narrow && points.map((p, i) => (
          <g key={p.key}>
            <text x="0" y={ys[i] - 1} fontSize="17" fontWeight="700">{p.year}</text>
            <text x="0" y={ys[i] + 15} fontSize="13" opacity=".8">{clip(String(p.name || ''), fixed ? 34 : 24)}</text>
          </g>
        ))}
        {AXES.map(([axis, label, colour]) => {
          const on = points.map((p, i) => ({ p, y: ys[i] })).filter(o => o.p[axis]);
          return (
            <g key={axis}>
              <rect x={x0[axis]} y={TOP - 16} width={pw} height={H - TOP + 10} rx="12" fill="var(--pg-surface)" />
              <line x1={X(axis, 0)} x2={X(axis, 0)} y1={TOP - 16} y2={H - 6} stroke="var(--pg-border2)" strokeDasharray="3 5" />
              <text x={x0[axis] + pw / 2} y="15" textAnchor="middle" fontSize="15" fontWeight="700">{label}</text>
              <text x={x0[axis] + 4} y="33" fontSize="13" opacity=".8">Left</text>
              <text x={x0[axis] + pw - 4} y="33" fontSize="13" opacity=".8" textAnchor="end">Right</text>
              {on.slice(1).map((b, i) => (
                <line key={b.p.key} x1={X(axis, on[i].p[axis])} y1={on[i].y} x2={X(axis, b.p[axis])} y2={b.y}
                  stroke={colour} strokeWidth="3" strokeDasharray={b.p.key === 'position' ? '7 7' : undefined} />
              ))}
              {points.map((p, i) => {
                const v = p[axis] || 0;
                const x = X(axis, v);
                const flip = v > 20;
                return (
                  <g key={p.key} className={`pt${active === p.key ? ' on' : ''}`}
                    {...(onPlace ? {
                      tabIndex: 0, role: 'slider', 'aria-label': `${p.year}, ${label.toLowerCase()}`,
                      'aria-valuemin': -100, 'aria-valuemax': 100, 'aria-valuenow': v,
                      'aria-valuetext': positionLabel(v) ?? NO_POSITION,
                      onPointerDown: (e) => drag(e, p, axis), onKeyDown: (e) => key(e, p, axis),
                    } : {})}>
                    <circle cx={x} cy={ys[i]} r="21" fill="transparent" />
                    <circle className="ring" cx={x} cy={ys[i]} r="14" fill="none" stroke="transparent" strokeWidth="2" />
                    <circle cx={x} cy={ys[i]} r="10" fill={v && p.key !== 'position' ? colour : 'var(--cp-card)'}
                      stroke={colour} strokeWidth="3" strokeDasharray={v ? undefined : '4 4'} />
                    {narrow && (
                      <text x={x + (flip ? -18 : 18)} y={ys[i] + 5} fontSize="13" fontWeight="600" textAnchor={flip ? 'end' : 'start'}>{p.year}</text>
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
