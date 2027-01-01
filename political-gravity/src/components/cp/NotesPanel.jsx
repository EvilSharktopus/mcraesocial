// src/components/cp/NotesPanel.jsx
//
// Everything a student saved from the article, beside whatever step needs it,
// so nobody has to go back through the whole reading to find a line.
import { useEffect, useRef, useState } from 'react';
import { PURPOSES, PURPOSE_IDS } from '../../data/cp';
import { Tag } from './bits';

function NoteText({ note, onSave, disabled }) {
  const [text, setText] = useState(note.note ?? '');
  const timer = useRef(null);
  const waiting = useRef(null);
  const save = useRef(onSave);
  useEffect(() => { save.current = onSave; });
  const send = () => {
    clearTimeout(timer.current);
    if (waiting.current === null) return;
    const value = waiting.current;
    waiting.current = null;
    save.current(value);
  };
  const sendRef = useRef(send);
  useEffect(() => { sendRef.current = send; });
  useEffect(() => () => sendRef.current(), []);
  return (
    <input id={`cp-note-${note.id}`} type="text" className="cp-in" aria-label="Your note" placeholder="Add your own note"
      value={text} disabled={disabled} onBlur={send}
      onChange={e => {
        setText(e.target.value);
        waiting.current = e.target.value;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => sendRef.current(), 900);
      }} />
  );
}

export default function NotesPanel({ notes, flags, filter, setFilter, open, setOpen, canWrite, onNote, onDelete, onJump, use }) {
  const count = (k) => (k === 'all' ? notes : k === 'diploma' ? flags : notes.filter(n => n.purpose === k)).length;
  const filters = [['all', 'All'], ...PURPOSE_IDS.map(k => [k, PURPOSES[k]]), ['diploma', 'Diploma']];
  const shown = (filter === 'all' ? notes : notes.filter(n => n.purpose === filter)).slice().reverse();
  return (
    <>
      <aside className={`cp-notes cp-stack${open ? ' open' : ''}`} aria-label="Your notes">
        <h2>{filter === 'diploma' ? 'Flagged for the diploma' : 'Project notes'}</h2>
        <div className="cp-row">
          {filters.map(([k, label]) => (
            <button key={k} type="button" className="cp-filter" aria-pressed={filter === k} onClick={() => setFilter(k)}>{label} {count(k)}</button>
          ))}
        </div>
        <div>
          {filter === 'diploma' ? (
            <>
              {flags.map(f => (
                <div key={f.id} className="cp-note">
                  <span className="cp-mut">{(f.tags ?? []).join(', ') || 'Diploma'}</span>
                  <p>“{f.quote}”</p>
                  {f.commentary && <p className="cp-mut">{f.commentary}</p>}
                </div>
              ))}
              <p className="cp-mut">{flags.length ? 'These are also in your Diploma Vault, where you can edit them.' : 'Nothing flagged from this article yet.'}</p>
            </>
          ) : shown.length ? shown.map(n => {
            const used = use?.ids.includes(n.id);
            return (
              <div key={n.id} className="cp-note">
                <Tag purpose={n.purpose} />
                <p>“{n.quote}”</p>
                <NoteText note={n} disabled={!canWrite} onSave={text => onNote(n.id, text)} />
                <div className="cp-row" style={{ marginTop: 6 }}>
                  {use && <button type="button" className="cp-btn s p" disabled={used || !canWrite} onClick={() => use.add(n.id)}>{used ? 'Used here' : 'Use here'}</button>}
                  <button type="button" className="cp-link" onClick={() => onJump(n)}>See it in the article</button>
                  {canWrite && <button type="button" className="cp-link" onClick={() => onDelete(n)}>Delete</button>}
                </div>
              </div>
            );
          }) : <p className="cp-mut">Nothing here yet. Highlight something in the article to save it.</p>}
        </div>
      </aside>
      <button type="button" className="cp-btn p cp-notes-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Close notes' : `Notes (${notes.length})`}
      </button>
    </>
  );
}
