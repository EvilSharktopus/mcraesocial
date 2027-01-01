// src/components/cp/ReadStep.jsx
//
// The article, and the bar that appears over a highlight: flag it for the
// diploma, or save it for the project and say what it is for.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PURPOSES, PURPOSE_IDS, locate } from '../../data/cp';

const WIDE = 700;

// A paragraph cut wherever a highlight starts or ends.
function marked(text, hits) {
  if (!hits.length) return text;
  const cuts = [...new Set([0, text.length, ...hits.flatMap(h => [h.s, h.e])])].sort((a, b) => a - b);
  return cuts.slice(0, -1).map((from, i) => {
    const to = cuts[i + 1];
    const on = hits.filter(h => h.s <= from && h.e >= to);
    const piece = text.slice(from, to);
    if (!on.length) return piece;
    const top = on[on.length - 1];
    return <mark key={from} data-note={top.id} className={`cp-${top.purpose}`}>{piece}</mark>;
  });
}

const Article = memo(function Article({ blocks, notes, innerRef }) {
  const hits = useMemo(() => {
    const out = {};
    for (const n of notes) for (const seg of locate(n, blocks)) (out[seg.b] ??= []).push({ ...seg, id: n.id, purpose: n.purpose });
    return out;
  }, [notes, blocks]);
  return (
    <article className="cp-article" ref={innerRef}>
      {blocks.map(([type, text], i) => {
        if (type === 'p') return <p key={i} data-b={i}>{marked(text, hits[i] ?? [])}</p>;
        return type === 'h2' ? <h2 key={i}>{text}</h2> : <h3 key={i}>{text}</h3>;
      })}
    </article>
  );
});

// The current selection as stretches of the article, or null.
function readSelection(article, blocks) {
  const s = window.getSelection();
  if (!article || !s?.rangeCount || s.isCollapsed) return null;
  const r = s.getRangeAt(0);
  const segs = [];
  for (const p of article.querySelectorAll('[data-b]')) {
    if (!r.intersectsNode(p)) continue;
    const upTo = (node, offset) => {
      const a = document.createRange();
      a.selectNodeContents(p);
      a.setEnd(node, offset);
      return a.toString().length;
    };
    const b = Number(p.dataset.b);
    const text = blocks[b][1];
    let from = p.contains(r.startContainer) ? upTo(r.startContainer, r.startOffset) : 0;
    let to = p.contains(r.endContainer) ? upTo(r.endContainer, r.endOffset) : text.length;
    while (from < to && /\s/.test(text[from])) from++;
    while (to > from && /\s/.test(text[to - 1])) to--;
    if (to <= from) continue;
    // Whole words, so a highlight that starts a letter late still reads properly.
    const inWord = (i) => /[\p{L}\p{N}]/u.test(text[i] ?? '');
    while (from > 0 && inWord(from) && inWord(from - 1)) from--;
    while (to < text.length && inWord(to - 1) && inWord(to)) to++;
    segs.push({ b, s: from, e: to, t: text.slice(from, to) });
  }
  const quote = segs.map(x => x.t).join(' ');
  return quote.length < 3 ? null : { segs, quote, box: r.getBoundingClientRect() };
}

function Bar({ sel, purposeOpen, onFlag, onProject, onPurpose }) {
  const ref = useRef(null);
  const [at, setAt] = useState(null);
  useEffect(() => {
    const { offsetWidth: w, offsetHeight: h } = ref.current;
    // On a phone the bar sits at the bottom, clear of the phone's own copy menu.
    if (window.innerWidth < WIDE) { setAt({ left: window.innerWidth / 2, top: window.innerHeight - h - 76 }); return; }
    const mid = sel.box.left + sel.box.width / 2;
    const above = sel.box.top - h - 10;
    setAt({
      left: Math.max(12 + w / 2, Math.min(window.innerWidth - 12 - w / 2, mid)),
      top: above > 70 ? above : Math.min(window.innerHeight - h - 12, sel.box.bottom + 10),
    });
  }, [sel, purposeOpen]);
  return createPortal(
    <div className="cp-pop">
      <div ref={ref} className="cp-bar" role="toolbar" aria-label="Save this highlight"
        style={at ? { left: at.left, top: at.top } : { visibility: 'hidden' }}
        onPointerDown={e => e.preventDefault()}>
        {purposeOpen ? (
          <>
            <span>What’s it for?</span>
            {PURPOSE_IDS.map(k => <button key={k} type="button" className={`t cp-${k}`} onClick={() => onPurpose(k)}>{PURPOSES[k]}</button>)}
          </>
        ) : (
          <>
            <button type="button" onClick={onFlag}>Flag for diploma</button>
            <button type="button" className="p" onClick={onProject}>Save for project</button>
          </>
        )}
      </div>
    </div>, document.body);
}

export default function ReadStep({ article, notes, canWrite, paused, onSave, onFlag, onMark, jump }) {
  const ref = useRef(null);
  const [sel, setSel] = useState(null);
  const [purposeOpen, setPurposeOpen] = useState(false);
  const purposeRef = useRef(false);
  useEffect(() => { purposeRef.current = purposeOpen; }, [purposeOpen]);

  const close = useCallback(() => { setSel(null); setPurposeOpen(false); }, []);

  useEffect(() => {
    if (!canWrite || paused) return;
    let timer = null;
    const read = () => {
      const next = readSelection(ref.current, article.blocks);
      // Tapping a purpose can drop the selection on a tablet; keep what was chosen.
      if (!next && purposeRef.current) return;
      setSel(next);
      setPurposeOpen(false);
    };
    const onChange = () => { clearTimeout(timer); timer = setTimeout(read, 150); };
    const onScroll = () => { if (window.innerWidth >= WIDE && !purposeRef.current) onChange(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const onDown = (e) => { if (purposeRef.current && !e.target.closest?.('.cp-bar')) close(); };
    document.addEventListener('selectionchange', onChange);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      document.removeEventListener('selectionchange', onChange);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('scroll', onScroll);
    };
  }, [article, canWrite, paused, close]);

  // "See it in the article" from a note.
  useEffect(() => {
    if (!jump) return;
    const el = ref.current?.querySelector(`mark[data-note="${CSS.escape(jump.id)}"]`)
      ?? ref.current?.querySelector(`[data-b="${jump.segs?.[0]?.b ?? 0}"]`);
    if (!el) return;
    el.scrollIntoView({ block: 'center' });
    el.classList.add('hit');
    const t = setTimeout(() => el.classList.remove('hit'), 2500);
    return () => { clearTimeout(t); el.classList.remove('hit'); };
  }, [jump]);

  return (
    <div onClick={e => {
      const m = e.target.closest('mark');
      if (m && window.getSelection().isCollapsed) onMark(m.dataset.note);
    }}>
      <Article blocks={article.blocks} notes={notes} innerRef={ref} />
      {sel && !paused && (
        <Bar sel={sel} purposeOpen={purposeOpen}
          onProject={() => setPurposeOpen(true)}
          onFlag={() => { onFlag(sel); window.getSelection().removeAllRanges(); close(); }}
          onPurpose={k => { onSave(sel, k); window.getSelection().removeAllRanges(); close(); }} />
      )}
    </div>
  );
}
