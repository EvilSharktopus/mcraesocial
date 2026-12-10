// src/pages/Teacher.jsx
import { useState, useEffect } from 'react';
import { useRoster, nameFor } from '../hooks/useRoster';
import { useAuth } from '../auth/AuthContext';
import { Link } from 'react-router-dom';
import NavBar from '../components/NavBar';
import {
  collection, doc, getDoc, getDocs, onSnapshot, query, setDoc, serverTimestamp, where, writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { useReadings } from '../hooks/useReadings';
import { STANDARD_READINGS, positionLabel } from '../data/readings';
import { GRADE_SCALE, gradeKey, scoreOf, overallFor, readingMark, partlyMarked } from '../data/rubric';
import { classKeyOf } from '../data/finalProject';
import { redoneSinceMarked, toGradeOn, handedInTime } from '../data/catchup';
import { dateStamp, downloadJson } from '../utils/download';
import ReadingEditorModal from '../components/ReadingEditorModal';
import FinalProjectAdmin from '../components/FinalProjectAdmin';
import AccountMerge from '../components/AccountMerge';
import StudentViewCard from '../components/StudentViewCard';

// The collections that hold student work for a reading, in the order the
// Reset confirmation lists them. Diploma Vault flags are deliberately not
// here: they are the student's own study notes, not an assignment.
const WORK_COLLECTIONS = [
  { name: 'plots',          label: 'positions and justifications' },
  { name: 'pg_reflections', label: 'reflections' },
  { name: 'pg_grades',      label: 'grades' },
];

const rowsOf = (snap) => snap.docs.map(d => ({ id: d.id, ...d.data() }));

// Firestore caps a batch at 500 operations.
async function deleteAll(refs) {
  for (let i = 0; i < refs.length; i += 400) {
    const batch = writeBatch(db);
    refs.slice(i, i + 400).forEach(ref => batch.delete(ref));
    await batch.commit();
  }
}

const NAV_TABS = ['Readings', 'Archive', 'Grading', 'Final Project', 'Settings'];

const ERA_ORDER = ['1700s', '1800s', '1900s', '2000s'];

// Group readings by era, eras in curriculum order and anything unrecognised last.
function byEra(list) {
  const groups = new Map(ERA_ORDER.map(e => [e, []]));
  for (const r of list) {
    const era = r.century || 'Other';
    if (!groups.has(era)) groups.set(era, []);
    groups.get(era).push(r);
  }
  return [...groups].filter(([, rs]) => rs.length > 0);
}


// ── Shared table/card styles ────────────────────────────────────────────────

const cardStyle = {
  backgroundColor: 'var(--pg-surface)',
  border: '1px solid var(--pg-border)',
  borderRadius: '16px',
};

const btnPrimary = {
  backgroundColor: 'var(--pg-primary)',
  color: 'var(--pg-on-primary)',
};

const btnGhost = {
  backgroundColor: 'var(--pg-surface2)',
  border: '1px solid var(--pg-border)',
  color: 'var(--pg-muted)',
};

// ── Tab panels ──────────────────────────────────────────────────────────────

// Helper: format a Firestore Timestamp or JS Date as "Jun 2 · 9:41 am"
function fmtTs(ts) {
  if (!ts) return null;
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

const saveReadings = (readings) =>
  setDoc(doc(db, 'settings', 'masterReadings'), { readings }, { merge: true });

const setArchived = (readings, id, archived) =>
  saveReadings(readings.map(r => (r.id === id ? { ...r, archived } : r)));

function ReadingsTab() {
  const { user } = useAuth();
  const { readings, loading } = useReadings();
  const [openReadings,  setOpenReadings]  = useState([]);
  const [reflectReadings, setReflectReadings] = useState([]);
  const [publishMeta,   setPublishMeta]   = useState({}); // { [id]: { publishedAt, publishedBy } }
  const [publishing,    setPublishing]    = useState({}); // { [id]: true/false }
  const [publishErr,    setPublishErr]    = useState({}); // { [id]: errorString }

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingReading, setEditingReading] = useState(null);
  const [actionErr, setActionErr] = useState(null);
  const [actionOk,  setActionOk]  = useState(null);
  const [resetting, setResetting] = useState(null); // reading id mid-reset
  const [collapsedEras, setCollapsedEras] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem('pg-collapsed-eras') || '[]')); }
    catch { return new Set(); }
  });

  function toggleEra(era) {
    const next = new Set(collapsedEras);
    next.has(era) ? next.delete(era) : next.add(era);
    localStorage.setItem('pg-collapsed-eras', JSON.stringify([...next]));
    setCollapsedEras(next);
  }

  // Every write goes through this so a failure is visible instead of silent.
  // Permission errors in particular used to leave the button looking fine.
  async function run(what, fn) {
    try {
      setActionErr(null);
      setActionOk(null);
      await fn();
    } catch (err) {
      console.error(`${what} failed:`, err);
      setActionErr(
        err.code === 'permission-denied'
          ? `${what} was blocked by Firestore permissions. The security rules need updating for this collection.`
          : `${what} failed: ${err.message}`
      );
    }
  }

  useEffect(() => {
    const unsub1 = onSnapshot(doc(db, 'settings', 'global'), snap => {
      if (snap.exists()) {
        setOpenReadings(snap.data().openReadings || []);
        setReflectReadings(snap.data().reflectReadings || []);
      }
    });
    // Published metadata lives in settings/publishedReadings
    const unsub2 = onSnapshot(doc(db, 'settings', 'publishedReadings'), snap => {
      if (snap.exists()) setPublishMeta(snap.data());
    });
    return () => { unsub1(); unsub2(); };
  }, []);

  // Discussion: the teacher's one click per reading. Students then pace
  // themselves — submit (final), read classmates' anonymous justifications
  // from the dots, and reflect on a point they read.
  function toggleReflect(readingId) {
    const current = new Set(reflectReadings);
    current.has(readingId) ? current.delete(readingId) : current.add(readingId);
    return run('Switching reflection mode', () =>
      setDoc(doc(db, 'settings', 'global'), { reflectReadings: Array.from(current) }, { merge: true }));
  }

  function toggleOpen(readingId) {
    const current = new Set(openReadings);
    current.has(readingId) ? current.delete(readingId) : current.add(readingId);
    return run('Opening or closing the time period', () =>
      setDoc(doc(db, 'settings', 'global'), { openReadings: Array.from(current) }, { merge: true }));
  }

  async function publishReading(r) {
    const url = r.url;
    setPublishing(p => ({ ...p, [r.id]: true }));
    setPublishErr(e => ({ ...e, [r.id]: null }));
    try {
      const res = await fetch('/api/fetch-reading', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docUrl: url }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unknown error');

      // Save the fetched HTML content to Firestore
      await setDoc(doc(db, 'readingContent', r.id), {
        html: data.html,
        publishedAt: serverTimestamp(),
        publishedBy: user?.email || 'teacher',
        sourceUrl: url,
      });
      // Save metadata for the table display
      await setDoc(doc(db, 'settings', 'publishedReadings'),
        { [r.id]: { publishedAt: new Date().toISOString(), publishedBy: user?.email || 'teacher' } },
        { merge: true }
      );
    } catch (err) {
      setPublishErr(e => ({ ...e, [r.id]: err.message }));
    } finally {
      setPublishing(p => ({ ...p, [r.id]: false }));
    }
  }

  async function handleSaveReading(data) {
    let newReadings = [...readings];
    if (editingReading) {
      const idx = newReadings.findIndex(r => r.id === editingReading.id);
      if (idx !== -1) {
        newReadings[idx] = { ...newReadings[idx], ...data };
      }
    } else {
      const newId = 'r' + (readings.length > 0 ? Math.max(...readings.map(r => parseInt(r.id.replace('r','')) || 0)) + 1 : 1);
      newReadings.push({ id: newId, ...data });
    }
    await run('Saving the time period', () =>
      setDoc(doc(db, 'settings', 'masterReadings'), { readings: newReadings }, { merge: true }));
    setEditorOpen(false);
  }

  async function handleDeleteReading(id) {
    if (!confirm('Are you sure you want to delete this time period?')) return;
    const newReadings = readings.filter(r => r.id !== id);
    await run('Deleting the time period', () =>
      setDoc(doc(db, 'settings', 'masterReadings'), { readings: newReadings }, { merge: true }));
  }

  // Replace the live list with the standard 14, keeping any doc URL already set
  // for a matching id and archiving whatever is left over.
  async function applyStandardList() {
    if (!confirm(
      `Set the reading list to the standard ${STANDARD_READINGS.length} time periods?\n\n` +
      'Time periods you have added that are not on the standard list are moved to ' +
      'the Archive tab, not deleted. Student work is not affected.'
    )) return;

    const existing = new Map(readings.map(r => [r.id, r]));
    const standard = STANDARD_READINGS.map(std => ({
      ...std,
      url: existing.get(std.id)?.url || std.url,
      archived: false,
    }));
    const standardIds = new Set(standard.map(r => r.id));
    const leftovers = readings
      .filter(r => !standardIds.has(r.id))
      .map(r => ({ ...r, archived: true }));

    await run('Loading the standard list', () => saveReadings([...standard, ...leftovers]));
  }

  // Wipe every student's work on one reading so the class can do it again.
  // A JSON copy of what is about to go is downloaded first, so a wrong click
  // is recoverable. Diploma Vault flags stay.
  async function resetReading(r) {
    setResetting(r.id);
    try {
      await run('Resetting student work', async () => {
        const snaps = await Promise.all(WORK_COLLECTIONS.map(c =>
          getDocs(query(collection(db, c.name), where('readingId', '==', r.id)))));
        const total = snaps.reduce((n, s) => n + s.size, 0);
        if (total === 0) {
          setActionOk(`Nothing to reset — no student work is stored for “${r.title}”.`);
          return;
        }
        const lines = WORK_COLLECTIONS.map((c, i) => `• ${snaps[i].size} ${c.label}`).join('\n');
        if (!confirm(
          `Reset “${r.title}”?\n\nThis permanently deletes:\n${lines}\n\n` +
          'Every student goes back to Not Started for this time period. ' +
          'Diploma Vault flags are kept.\n\n' +
          'A copy of the deleted work is downloaded first, in case this was a mistake.'
        )) return;

        downloadJson(`political-gravity-${r.id}-before-reset-${dateStamp()}.json`, {
          exportedAt: new Date().toISOString(),
          reading: { id: r.id, title: r.title },
          ...Object.fromEntries(WORK_COLLECTIONS.map((c, i) => [c.name, rowsOf(snaps[i])])),
        });
        await deleteAll(snaps.flatMap(s => s.docs.map(d => d.ref)));
        setActionOk(`Reset “${r.title}” — deleted ${total} item${total === 1 ? '' : 's'}. A copy was downloaded.`);
      });
    } finally {
      setResetting(null);
    }
  }

  if (loading) {
    return <div className="p-10 text-center" style={{ color: 'var(--pg-dim)' }}>Loading readings...</div>;
  }

  const active = readings.filter(r => !r.archived);

  return (
    <>
      <div className="flex items-center justify-between mb-6 gap-4">
        <div>
          <h1 className="font-display font-bold text-xl" style={{ color: 'var(--pg-text)' }}>Readings</h1>
          <p className="text-xs mt-1" style={{ color: 'var(--pg-dim)' }}>
            Manage time periods. Edit in Google Docs anytime, then hit <strong>Publish ↑</strong> to push the latest version to students.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={applyStandardList}
            className="text-sm font-semibold px-4 py-2 rounded-xl hover:opacity-80 transition-opacity"
            style={btnGhost}
            title="Set the list to the standard time periods, archiving anything else"
          >
            Load standard list
          </button>
          <button
            onClick={() => { setEditingReading(null); setEditorOpen(true); }}
            className="text-sm font-semibold px-4 py-2 rounded-xl hover:opacity-80 transition-opacity"
            style={btnPrimary}
          >
            + New Time Period
          </button>
        </div>
      </div>

      {actionErr && (
        <div className="rounded-2xl p-4 mb-4 text-sm flex items-start justify-between gap-4"
          style={{ backgroundColor: 'var(--pg-surface)', border: '1px solid #ef4444', color: 'var(--pg-text)' }}>
          <span>⚠ {actionErr}</span>
          <button onClick={() => setActionErr(null)} className="shrink-0 opacity-60 hover:opacity-100">✕</button>
        </div>
      )}
      {actionOk && (
        <div className="rounded-2xl p-4 mb-4 text-sm flex items-start justify-between gap-4" role="status"
          style={{ backgroundColor: 'var(--pg-surface)', border: '1px solid #22c55e', color: 'var(--pg-text)' }}>
          <span>✓ {actionOk}</span>
          <button onClick={() => setActionOk(null)} className="shrink-0 opacity-60 hover:opacity-100">✕</button>
        </div>
      )}

      <ReadingEditorModal 
        isOpen={editorOpen} 
        onClose={() => setEditorOpen(false)} 
        onSave={handleSaveReading} 
        reading={editingReading} 
      />

      {active.length === 0 && (
        <div style={cardStyle} className="p-6 text-center">
          <p className="font-semibold" style={{ color: 'var(--pg-text)' }}>No time periods yet</p>
          <p className="text-xs mt-1" style={{ color: 'var(--pg-dim)' }}>
            Use <strong>Load standard list</strong> above to add the standard {STANDARD_READINGS.length} time periods.
          </p>
        </div>
      )}

      <div className="space-y-6">
      {byEra(active).map(([era, group]) => {
        const eraOpen = !collapsedEras.has(era);
        return (
        <div key={era}>
        <button
          onClick={() => toggleEra(era)}
          className="font-display font-bold text-sm mb-2 px-1 hover:opacity-80 transition-opacity"
          style={{ color: 'var(--pg-muted)' }}
        >
          {eraOpen ? '▾' : '▸'} {era}
          {!eraOpen && <span className="font-normal ml-2">({group.length})</span>}
        </button>
        {eraOpen && (
        <div style={cardStyle} className="overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr style={{ borderBottom: '1px solid var(--pg-border)' }}>
              {['#', 'Time Period', 'Published', 'Status', 'Actions'].map(h => (
                <th key={h} className="text-left px-5 py-3 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--pg-dim)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {group.map((r, i) => {
              const isOpen    = openReadings.includes(r.id);
              const isReflect = reflectReadings.includes(r.id);
              const meta      = publishMeta[r.id];
              const isPublished = !!meta;
              const isPub     = publishing[r.id];
              const err       = publishErr[r.id];
              const docUrl    = r.url;

              return (
                <tr key={r.id} style={{ borderBottom: i < group.length - 1 ? '1px solid var(--pg-border)' : 'none' }}>

                  {/* Position in the overall list */}
                  <td className="px-5 py-4 text-xs" style={{ color: 'var(--pg-dim)' }}>
                    {active.indexOf(r) + 1}
                  </td>

                  {/* Title */}
                  <td className="px-5 py-4 font-medium" style={{ color: 'var(--pg-text)' }}>
                    <div>{r.title}</div>
                    <div className="text-xs mt-0.5" style={{ color: 'var(--pg-dim)' }}>{r.century}</div>
                  </td>

                  {/* Published status */}
                  <td className="px-5 py-4">
                    {isPublished ? (
                      <div>
                        <span className="text-xs font-semibold" style={{ color: '#22c55e' }}>✓ Published</span>
                        <div className="text-[11px] mt-0.5" style={{ color: 'var(--pg-dim)' }}>
                          {fmtTs(meta.publishedAt)}
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs" style={{ color: 'var(--pg-dim)' }}>Not published</span>
                    )}
                    {err && (
                      <div className="text-[11px] mt-1" style={{ color: '#ef4444' }} title={err}>
                        ⚠ {err.length > 40 ? err.slice(0, 40) + '…' : err}
                      </div>
                    )}
                  </td>

                  {/* Open/Closed toggle */}
                  <td className="px-5 py-4">
                    <button
                      onClick={() => toggleOpen(r.id)}
                      className="text-xs font-semibold hover:opacity-80 transition-opacity px-3 py-1.5 rounded-full border"
                      style={{
                        color: isOpen ? '#22c55e' : 'var(--pg-dim)',
                        borderColor: isOpen ? '#22c55e44' : 'var(--pg-border)',
                        backgroundColor: isOpen ? '#22c55e11' : 'transparent',
                      }}
                    >
                      {isOpen ? '● Open' : '○ Closed'}
                    </button>
                    <button
                      onClick={() => toggleReflect(r.id)}
                      className="block mt-1.5 text-xs font-semibold hover:opacity-80 transition-opacity px-3 py-1.5 rounded-full border"
                      style={{
                        color: isReflect ? 'var(--pg-primary)' : 'var(--pg-dim)',
                        borderColor: isReflect ? 'var(--pg-primary)' : 'var(--pg-border)',
                        backgroundColor: isReflect ? 'var(--pg-surface2)' : 'transparent',
                      }}
                      title="Open the discussion: students who submit see the class's dots, read classmates' justifications anonymously, and write a reflection"
                    >
                      {isReflect ? '◆ Discussion open' : '◇ Open discussion'}
                    </button>
                  </td>

                  {/* Actions */}
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-3 flex-wrap">
                      {/* Publish button */}
                      <button
                        onClick={() => publishReading(r)}
                        disabled={isPub}
                        className="text-xs font-semibold px-3 py-1.5 rounded-lg transition-opacity hover:opacity-80 disabled:opacity-50"
                        style={{ backgroundColor: 'var(--pg-primary)', color: 'var(--pg-on-primary)' }}
                        title={isPublished ? 'Re-publish latest version from Google Docs' : 'Fetch content from Google Docs and publish to students'}
                      >
                        {isPub ? '⏳ Publishing…' : isPublished ? '↑ Re-publish' : '↑ Publish'}
                      </button>

                      <span style={{ color: 'var(--pg-faint)' }}>|</span>

                      <button
                        onClick={() => { setEditingReading(r); setEditorOpen(true); }}
                        className="text-xs hover:opacity-80 transition-opacity font-semibold"
                        style={{ color: 'var(--pg-text)' }}
                      >
                        Edit
                      </button>

                      <button
                        onClick={() => run('Archiving the time period', () => setArchived(readings, r.id, true))}
                        className="text-xs hover:opacity-80 transition-opacity font-semibold"
                        style={{ color: 'var(--pg-muted)' }}
                        title="Move to the Archive tab — hidden from students, not deleted"
                      >
                        Archive
                      </button>

                      <button
                        onClick={() => resetReading(r)}
                        disabled={resetting === r.id}
                        className="text-xs hover:opacity-80 transition-opacity font-semibold disabled:opacity-50"
                        style={{ color: 'var(--pg-error)' }}
                        title="Delete every student's positions, reflections and grades for this time period so the class can start it fresh"
                      >
                        {resetting === r.id ? 'Resetting…' : 'Reset'}
                      </button>

                      <button
                        onClick={() => handleDeleteReading(r.id)}
                        className="text-xs hover:opacity-80 transition-opacity font-semibold"
                        style={{ color: 'var(--pg-error)' }}
                      >
                        Delete
                      </button>

                      <span style={{ color: 'var(--pg-faint)' }}>|</span>

                      {/* View Google Doc */}
                      <a
                        href={docUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs hover:opacity-80 transition-opacity"
                        style={{ color: 'var(--pg-muted)' }}
                      >
                        Docs ↗
                      </a>

                      <span style={{ color: 'var(--pg-faint)' }}>|</span>

                      <Link
                        to={`/seminar/${r.id}`}
                        className="text-xs hover:opacity-80 transition-opacity"
                        style={{ color: 'var(--pg-muted)' }}
                      >
                        Seminar
                      </Link>

                      <Link
                        to={`/seminar/${r.id}?project=1`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-semibold px-3 py-1.5 rounded-lg transition-opacity hover:opacity-80"
                        style={{ backgroundColor: 'var(--pg-surface2)', border: '1px solid var(--pg-border)', color: 'var(--pg-text)' }}
                        title="Open the class board full size in a new tab, ready for the projector"
                      >
                        📽 Project
                      </Link>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
        )}
        </div>
        );
      })}
      </div>
    </>
  );
}

function ArchiveTab() {
  const { readings, loading } = useReadings();
  const archived = readings.filter(r => r.archived);

  if (loading) {
    return <div className="p-10 text-center" style={{ color: 'var(--pg-dim)' }}>Loading readings...</div>;
  }

  return (
    <>
      <div className="mb-6">
        <h1 className="font-display font-bold text-xl" style={{ color: 'var(--pg-text)' }}>Archive</h1>
        <p className="text-xs mt-1" style={{ color: 'var(--pg-dim)' }}>
          Time periods no longer in the reading list. Students never see these. Restore one to
          put it back on the Readings tab — the Google Doc link is kept either way.
        </p>
      </div>

      {archived.length === 0 ? (
        <div style={cardStyle} className="p-6 text-center">
          <p className="font-semibold" style={{ color: 'var(--pg-text)' }}>Nothing archived</p>
          <p className="text-xs mt-1" style={{ color: 'var(--pg-dim)' }}>
            Archiving a time period on the Readings tab moves it here.
          </p>
        </div>
      ) : (
        <div style={cardStyle} className="overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr style={{ borderBottom: '1px solid var(--pg-border)' }}>
                {['Time Period', 'Actions'].map(h => (
                  <th key={h} className="text-left px-5 py-3 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--pg-dim)' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {archived.map((r, i) => (
                <tr key={r.id} style={{ borderBottom: i < archived.length - 1 ? '1px solid var(--pg-border)' : 'none' }}>
                  <td className="px-5 py-4 font-medium" style={{ color: 'var(--pg-text)' }}>
                    <div>{r.title}</div>
                    <div className="text-xs mt-0.5" style={{ color: 'var(--pg-dim)' }}>{r.century}</div>
                  </td>
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-3 flex-wrap">
                      <button
                        onClick={() => setArchived(readings, r.id, false)}
                        className="text-xs font-semibold px-3 py-1.5 rounded-lg transition-opacity hover:opacity-80"
                        style={btnGhost}
                      >
                        ↩ Restore
                      </button>
                      <a
                        href={r.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs hover:opacity-80 transition-opacity"
                        style={{ color: 'var(--pg-muted)' }}
                      >
                        Docs ↗
                      </a>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

const DESK_SUBMIT_BASE = 'https://desk.mcraesocial.com/submit';

const GRADING_VIEWS = [
  { key: 'plots',          label: 'View plots' },
  { key: 'justifications', label: 'View justifications' },
  { key: 'reflections',    label: 'View reflections' },
  { key: 'grades',         label: 'View grades' },
];



// One reading's mark as the teacher and the student both see it: the
// average of the pieces marked, flagged while one of the two is outstanding.
function markLabel(grade) {
  const mark = readingMark(grade);
  if (mark === null) return 'Not marked';
  return partlyMarked(grade) ? `${mark}% so far` : `${mark}%`;
}

// Each student's average across everything marked so far.
function OverallGrades({ readings, grades, roster, who }) {
  const [cls, setCls] = useState('all');
  const ids = readings.map(r => r.id);
  // Everyone on the roster, plus any marked account that is not on it.
  const uids = new Set(Object.keys(roster));
  for (const g of Object.values(grades)) if (g?.uid && ids.includes(g.readingId)) uids.add(g.uid);
  const classOf = (uid) => (roster[uid] ? classKeyOf(roster[uid]) : 'No class');
  const classes = [...new Set([...uids].map(classOf))].sort();
  const rows = [...uids]
    .filter(uid => cls === 'all' || classOf(uid) === cls)
    .map(uid => ({ uid, name: who(uid), cls: classOf(uid), ...overallFor(grades, uid, ids) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const marked = rows.filter(r => r.overall !== null);
  const classAvg = marked.length ? Math.round(marked.reduce((n, r) => n + r.overall, 0) / marked.length) : null;
  const pct = (v) => (v === null ? <span style={{ color: 'var(--pg-dim)' }}>—</span> : `${v}%`);

  return (
    <div className="rounded-2xl p-5" style={cardStyle}>
      <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
        <p className="text-xs max-w-xl" style={{ color: 'var(--pg-dim)' }}>
          The average of every piece you have marked so far, across the {ids.length} time period{ids.length === 1 ? '' : 's'} on
          the reading list. Each justification and each reflection counts once. A piece with no mark yet is left out, not counted as zero.
        </p>
        <select value={cls} onChange={e => setCls(e.target.value)} className="rounded-lg px-3 py-1.5 text-sm focus:outline-none"
          style={{ backgroundColor: 'var(--pg-surface2)', border: '1px solid var(--pg-border)', color: 'var(--pg-text)' }}>
          <option value="all">All classes</option>
          {classes.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      {rows.length === 0 ? <p className="text-sm" style={{ color: 'var(--pg-dim)' }}>No students yet.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm" style={{ color: 'var(--pg-text)' }}>
            <thead>
              <tr className="text-left text-xs" style={{ color: 'var(--pg-dim)' }}>
                <th className="font-semibold pb-2">Student</th>
                {cls === 'all' && <th className="font-semibold pb-2">Class</th>}
                <th className="font-semibold pb-2 text-right">Overall</th>
                <th className="font-semibold pb-2 text-right">Justifications</th>
                <th className="font-semibold pb-2 text-right">Reflections</th>
                <th className="font-semibold pb-2 text-right">Marked</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.uid} style={{ borderTop: '1px solid var(--pg-border)' }}>
                  <td className="py-2 pr-3 whitespace-nowrap">{r.name}</td>
                  {cls === 'all' && <td className="py-2 pr-3 whitespace-nowrap" style={{ color: 'var(--pg-muted)' }}>{r.cls}</td>}
                  <td className="py-2 pl-3 text-right font-bold">{pct(r.overall)}</td>
                  <td className="py-2 pl-3 text-right">{pct(r.justification)}</td>
                  <td className="py-2 pl-3 text-right">{pct(r.reflection)}</td>
                  <td className="py-2 pl-3 text-right whitespace-nowrap" style={{ color: 'var(--pg-muted)' }}>
                    {r.pieces ? `${r.pieces} piece${r.pieces === 1 ? '' : 's'} · ${r.readings} period${r.readings === 1 ? '' : 's'}` : 'nothing yet'}
                  </td>
                </tr>
              ))}
            </tbody>
            {classAvg !== null && (
              <tfoot>
                <tr style={{ borderTop: '2px solid var(--pg-border)' }}>
                  <td className="py-2 pr-3 font-semibold" colSpan={cls === 'all' ? 2 : 1}>Average of {marked.length} marked student{marked.length === 1 ? '' : 's'}</td>
                  <td className="py-2 pl-3 text-right font-bold">{classAvg}%</td>
                  <td colSpan={3} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </div>
  );
}

// Who is using the Diploma Vault. Saving a quote is the only trace the
// Study Package leaves: opening it or reading it records nothing, so a
// student with no flags may still have looked. Counts and dates only; the
// quotes themselves stay in the student's own Vault.
function DiplomaVaultUse({ roster, who }) {
  const [flags, setFlags] = useState(null);
  const [cls,   setCls]   = useState('all');

  useEffect(() => onSnapshot(collection(db, 'diplomaFlags'),
    s => setFlags(s.docs.map(d => d.data())),
    error => { console.error('Error fetching diplomaFlags:', error); setFlags([]); }), []);

  if (flags === null) {
    return <div className="p-10 text-center" style={{ color: 'var(--pg-dim)' }}>Loading the Diploma Vault…</div>;
  }

  const byUid = new Map();
  for (const f of flags) {
    if (!f?.uid) continue;
    const t = f.createdAt?.toDate ? f.createdAt.toDate() : null;
    const row = byUid.get(f.uid) || { count: 0, last: null, readings: new Set() };
    row.count += 1;
    if (t && (!row.last || t > row.last)) row.last = t;
    if (f.readingId) row.readings.add(f.readingId);
    byUid.set(f.uid, row);
  }
  // Everyone on the roster, plus any account with flags that is not on it.
  const uids = new Set([...Object.keys(roster), ...byUid.keys()]);
  const classOf = (uid) => (roster[uid] ? classKeyOf(roster[uid]) : 'No class');
  const classes = [...new Set([...uids].map(classOf))].sort();
  const rows = [...uids]
    .filter(uid => cls === 'all' || classOf(uid) === cls)
    .map(uid => ({ uid, name: who(uid), cls: classOf(uid), ...(byUid.get(uid) || { count: 0, last: null, readings: new Set() }) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const using = rows.filter(r => r.count > 0).length;
  const fmtDay = (d) => d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });

  return (
    <div className="rounded-2xl p-5" style={cardStyle}>
      <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
        <p className="text-xs max-w-xl" style={{ color: 'var(--pg-dim)' }}>
          {using} of {rows.length} student{rows.length === 1 ? '' : 's'} have saved at least one quote to their Diploma Vault.
          Only saved quotes are recorded: a student who opens the Study Package without flagging anything leaves no trace.
        </p>
        <select value={cls} onChange={e => setCls(e.target.value)} className="rounded-lg px-3 py-1.5 text-sm focus:outline-none"
          style={{ backgroundColor: 'var(--pg-surface2)', border: '1px solid var(--pg-border)', color: 'var(--pg-text)' }}>
          <option value="all">All classes</option>
          {classes.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      {rows.length === 0 ? <p className="text-sm" style={{ color: 'var(--pg-dim)' }}>No students yet.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm" style={{ color: 'var(--pg-text)' }}>
            <thead>
              <tr className="text-left text-xs" style={{ color: 'var(--pg-dim)' }}>
                <th className="font-semibold pb-2">Student</th>
                {cls === 'all' && <th className="font-semibold pb-2">Class</th>}
                <th className="font-semibold pb-2 text-right">Quotes saved</th>
                <th className="font-semibold pb-2 text-right">Readings</th>
                <th className="font-semibold pb-2 text-right">Last saved</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.uid} style={{ borderTop: '1px solid var(--pg-border)' }}>
                  <td className="py-2 pr-3 whitespace-nowrap">{r.name}</td>
                  {cls === 'all' && <td className="py-2 pr-3 whitespace-nowrap" style={{ color: 'var(--pg-muted)' }}>{r.cls}</td>}
                  <td className="py-2 pl-3 text-right font-bold">{r.count || <span style={{ color: 'var(--pg-dim)' }}>—</span>}</td>
                  <td className="py-2 pl-3 text-right">{r.readings.size || <span style={{ color: 'var(--pg-dim)' }}>—</span>}</td>
                  <td className="py-2 pl-3 text-right whitespace-nowrap" style={{ color: 'var(--pg-muted)' }}>
                    {r.last ? fmtDay(r.last) : 'never'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function GradingTab() {
  const { readings, loading } = useReadings();
  const [plots,       setPlots]       = useState(null);
  const [reflections, setReflections] = useState(null);
  const [users,       setUsers]       = useState({});
  const roster = useRoster();
  const [grades,      setGrades]      = useState({});
  const [expanded,    setExpanded]    = useState(null);   // reading id
  const [view,        setView]        = useState('plots');
  const [mode,        setMode]        = useState('readings'); // 'readings' | 'overall'

  useEffect(() => {
    const rows = (snap) => snap.docs.map(d => ({ id: d.id, ...d.data() }));
    const fail = (name, setter) => (error) => {
      console.error(`Error fetching ${name}:`, error);
      setter([]);
    };
    const unsubPlots = onSnapshot(collection(db, 'plots'),
      s => setPlots(rows(s)), fail('plots', setPlots));
    const unsubReflections = onSnapshot(collection(db, 'pg_reflections'),
      s => setReflections(rows(s)), fail('pg_reflections', setReflections));
    const unsubGrades = onSnapshot(collection(db, 'pg_grades'),
      s => setGrades(Object.fromEntries(s.docs.map(d => [d.id, d.data()]))),
      error => console.error('Error fetching grades:', error));
    const unsubUsers = onSnapshot(collection(db, 'users'),
      s => setUsers(Object.fromEntries(s.docs.map(d => [d.id, d.data()]))),
      error => console.error('Error fetching users:', error));
    return () => { unsubPlots(); unsubReflections(); unsubGrades(); unsubUsers(); };
  }, []);

  // First name and code from Desk's roster when the account has one; the
  // code keys the teacher's spreadsheet of full names.
  const who = (uid) => nameFor(roster, uid, users[uid]?.displayName || users[uid]?.email || uid);

  // Clicking the band already set clears it, so a misclick is undoable.
  // The exception is a piece redone since it was marked Poor: clicking Poor
  // there means "still Poor", so the band stays and the mark gets a new
  // time, which takes the piece off the redone list.
  async function setGrade(uid, readingId, field, code, { redone = false } = {}) {
    const key = gradeKey(uid, readingId);
    const next = grades[key]?.[field] === code && !redone ? null : code;
    try {
      await setDoc(doc(db, 'pg_grades', key),
        // Each piece keeps the time of its own mark, so the missing-work queue
        // can tell a piece redone since it was marked Poor from one that was
        // not, even after the other piece is marked later.
        { uid, readingId, [field]: next, [`${field}At`]: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true });
    } catch (err) {
      console.error('Failed to save grade:', err);
      alert(err.code === 'permission-denied'
        ? 'Saving the grade was blocked by Firestore permissions — the pg_grades rule is missing.'
        : `Failed to save grade: ${err.message}`);
    }
  }

  if (loading || plots === null || reflections === null) {
    return <div className="p-10 text-center" style={{ color: 'var(--pg-dim)' }}>Loading submissions…</div>;
  }

  const active = readings.filter(r => !r.archived);

  // Everything a student has submitted for one reading, newest name order.
  function submissionsFor(readingId) {
    const byUid = new Map();
    for (const p of plots.filter(p => p.readingId === readingId && p.uid)) {
      byUid.set(p.uid, { uid: p.uid, plot: p, reflection: null });
    }
    for (const f of reflections.filter(f => f.readingId === readingId && f.uid)) {
      const entry = byUid.get(f.uid) || { uid: f.uid, plot: null, reflection: null };
      entry.reflection = f;
      byUid.set(f.uid, entry);
    }
    return [...byUid.values()].sort((a, b) => who(a.uid).localeCompare(who(b.uid)));
  }

  // Everything waiting on a mark, across the reading list: handed in and
  // not marked yet, or redone since it was marked Poor.
  const waiting = active.flatMap(r => submissionsFor(r.id).flatMap(s => {
    const grade = grades[gradeKey(s.uid, r.id)];
    return toGradeOn({ plot: s.plot, reflection: s.reflection, grade }).map(t => ({ ...t, reading: r, sub: s, grade, key: `${s.uid}_${r.id}_${t.piece}` }));
  }));

  return (
    <>
      <h1 className="font-display font-bold text-xl mb-1" style={{ color: 'var(--pg-text)' }}>Grading</h1>
      <p className="text-sm mb-4" style={{ color: 'var(--pg-dim)' }}>Review student plots, justifications, and reflections</p>

      <div className="flex gap-2 mb-6">
        {[['readings', 'By reading'], ['ungraded', `Ungraded${waiting.length ? ` (${waiting.length})` : ''}`], ['overall', 'Overall grade'], ['vault', 'Diploma Vault']].map(([key, label]) => (
          <button key={key} onClick={() => setMode(key)}
            className="text-sm font-semibold px-4 py-2 rounded-xl hover:opacity-80 transition-opacity"
            style={mode === key ? btnPrimary : btnGhost}>
            {label}
          </button>
        ))}
      </div>

      {mode === 'overall' && <OverallGrades readings={active} grades={grades} roster={roster} who={who} />}

      {mode === 'vault' && <DiplomaVaultUse roster={roster} who={who} />}

      {mode === 'ungraded' && (
        <UngradedList waiting={waiting} readings={active} grades={grades} roster={roster} who={who}
          submissionOf={(uid, readingId) => submissionsFor(readingId).find(s => s.uid === uid)}
          onGrade={setGrade} />
      )}

      {mode === 'readings' && active.length === 0 && (
        <div style={cardStyle} className="p-6 text-center">
          <p className="text-sm" style={{ color: 'var(--pg-dim)' }}>No time periods on the reading list yet.</p>
        </div>
      )}

      {mode === 'readings' && <div className="space-y-3">
        {active.map(r => {
          const subs      = submissionsFor(r.id);
          const isOpen    = expanded === r.id;
          // Autosaved drafts are visible below but do not count as handed in.
          const nDone     = subs.filter(s => s.reflection && s.reflection.draft !== true).length;
          // Marked Poor, then handed in again: these want a second look.
          const nRedone   = subs.filter(s => ['justification', 'reflection'].some(piece =>
            redoneSinceMarked({ plot: s.plot, reflection: s.reflection, grade: grades[gradeKey(s.uid, r.id)] }, piece))).length;

          return (
            <div key={r.id} className="rounded-2xl p-5" style={cardStyle}>
              <div className="flex items-center justify-between mb-3 gap-4">
                <button
                  onClick={() => setExpanded(isOpen ? null : r.id)}
                  className="font-semibold text-left hover:opacity-80 transition-opacity"
                  style={{ color: 'var(--pg-text)' }}
                >
                  {isOpen ? '▾' : '▸'} {r.title}
                </button>
                <span className="text-xs shrink-0" style={{ color: 'var(--pg-dim)' }}>
                  {subs.length === 0
                    ? 'No submissions'
                    : `${subs.length} submission${subs.length === 1 ? '' : 's'}` +
                      (nDone ? ` · ${nDone} reflected` : '')}
                  {nRedone > 0 && <span style={{ color: '#f59e0b' }}> · ↻ {nRedone} redone since marked</span>}
                </span>
              </div>

              <div className="flex gap-2 flex-wrap">
                {GRADING_VIEWS.map(({ key, label }) => (
                  <button
                    key={key}
                    onClick={() => { setExpanded(r.id); setView(key); }}
                    className="text-xs font-medium px-3 py-1.5 rounded-lg hover:opacity-80 transition-opacity"
                    style={isOpen && view === key
                      ? { ...btnGhost, borderColor: 'var(--pg-primary)', color: 'var(--pg-text)' }
                      : btnGhost}
                  >
                    {label}
                  </button>
                ))}
                {r.deskAssignmentId && (
                  <a
                    href={`${DESK_SUBMIT_BASE}/${r.deskAssignmentId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-medium px-3 py-1.5 rounded-lg hover:opacity-80 transition-opacity"
                    style={btnGhost}
                  >
                    Open in Desk ↗
                  </a>
                )}
              </div>

              {isOpen && (
                <div className="mt-4 space-y-2">
                  {subs.length === 0 ? (
                    <p className="text-xs" style={{ color: 'var(--pg-dim)' }}>
                      Nothing submitted for this time period yet.
                    </p>
                  ) : subs.map(s => (
                    <div key={s.uid} className="rounded-xl p-3 text-sm"
                      style={{ backgroundColor: 'var(--pg-surface2)', border: '1px solid var(--pg-border)' }}>
                      <div className="flex items-center justify-between gap-3 mb-1">
                        <span className="font-medium" style={{ color: 'var(--pg-text)' }}>{who(s.uid)}</span>
                        <span className="text-[11px] shrink-0" style={{ color: 'var(--pg-dim)' }}>
                          {view === 'grades'
                            ? markLabel(grades[gradeKey(s.uid, r.id)])
                            : fmtTs((view === 'reflections' ? s.reflection : s.plot)?.updatedAt)}
                        </span>
                      </div>
                      <GradingDetail
                        view={view}
                        sub={s}
                        grade={grades[gradeKey(s.uid, r.id)]}
                        onGrade={(field, code) => setGrade(s.uid, r.id, field, code, {
                          redone: redoneSinceMarked({ plot: s.plot, reflection: s.reflection, grade: grades[gradeKey(s.uid, r.id)] }, field),
                        })}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>}
    </>
  );
}

// The marking queue: every piece waiting on a mark, by time period, with
// the student's name, what they wrote and the bands to click. A piece
// marked here stays on the page, dimmed, until the teacher leaves the
// view, so a misclick can be put right before it disappears.
function UngradedList({ waiting, readings, grades, roster, who, submissionOf, onGrade }) {
  const [cls, setCls] = useState('all');
  const [done, setDone] = useState({});   // key → { uid, reading, piece, label } marked during this visit
  const classOf = (uid) => (roster[uid] ? classKeyOf(roster[uid]) : 'No class');

  // What is waiting now, plus what was marked a moment ago.
  const byKey = new Map(waiting.map(w => [w.key, w]));
  for (const [key, d] of Object.entries(done)) {
    if (byKey.has(key)) continue;
    const sub = submissionOf(d.uid, d.reading.id);
    if (sub) byKey.set(key, { ...d, key, sub, grade: grades[gradeKey(d.uid, d.reading.id)], why: 'done' });
  }
  const all = [...byKey.values()];
  const classes = [...new Set(all.map(w => classOf(w.sub.uid)))].sort();
  const shown = all.filter(w => cls === 'all' || classOf(w.sub.uid) === cls);
  const left = shown.filter(w => w.why !== 'done');
  const nRedone = left.filter(w => w.why === 'redone').length;
  const order = { justification: 0, reflection: 1 };

  const pick = (w, code) => {
    setDone(prev => ({ ...prev, [w.key]: { uid: w.sub.uid, reading: w.reading, piece: w.piece, label: w.label } }));
    onGrade(w.sub.uid, w.reading.id, w.piece, code, { redone: w.why === 'redone' });
  };

  return (
    <div className="space-y-3">
      <div className="rounded-2xl p-5" style={cardStyle}>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="text-sm max-w-xl" style={{ color: 'var(--pg-text)' }}>
            {left.length === 0
              ? 'Nothing is waiting on a mark.'
              : <><strong>{left.length}</strong> piece{left.length === 1 ? '' : 's'} to mark
                  {nRedone > 0 && <span style={{ color: '#f59e0b' }}> · ↻ {nRedone} redone since you marked {nRedone === 1 ? 'it' : 'them'} Poor</span>}</>}
            <span className="block text-xs mt-1" style={{ color: 'var(--pg-dim)' }}>
              Handed in and not marked yet, or marked Poor and handed in again. Drafts are not listed. A piece you mark here stays
              on the page until you leave this view, in case of a misclick.
            </span>
          </div>
          {classes.length > 1 && (
            <select value={cls} onChange={e => setCls(e.target.value)} className="rounded-lg px-3 py-1.5 text-sm focus:outline-none"
              style={{ backgroundColor: 'var(--pg-surface2)', border: '1px solid var(--pg-border)', color: 'var(--pg-text)' }}>
              <option value="all">All classes</option>
              {classes.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          )}
        </div>
      </div>

      {readings.map(r => {
        const items = shown.filter(w => w.reading.id === r.id)
          .sort((a, b) => who(a.sub.uid).localeCompare(who(b.sub.uid)) || order[a.piece] - order[b.piece]);
        if (items.length === 0) return null;
        const open = items.filter(w => w.why !== 'done').length;
        return (
          <div key={r.id} className="rounded-2xl p-5" style={cardStyle}>
            <div className="flex items-center justify-between gap-4 mb-3">
              <span className="font-semibold" style={{ color: 'var(--pg-text)' }}>{r.title}</span>
              <span className="text-xs shrink-0" style={{ color: 'var(--pg-dim)' }}>{open === 0 ? 'all marked' : `${open} to mark`}</span>
            </div>
            <div className="space-y-2">
              {items.map(w => {
                const work = w.piece === 'justification' ? w.sub.plot : w.sub.reflection;
                const text = w.piece === 'justification' ? w.sub.plot?.justification : w.sub.reflection?.reflection;
                const band = w.grade?.[w.piece];
                return (
                  <div key={w.key} data-ungraded={w.why} className="rounded-xl p-3 text-sm"
                    style={{ backgroundColor: 'var(--pg-surface2)', border: '1px solid var(--pg-border)', opacity: w.why === 'done' ? 0.6 : 1 }}>
                    <div className="flex items-center justify-between gap-3 mb-1 flex-wrap">
                      <span className="font-medium" style={{ color: 'var(--pg-text)' }}>
                        {who(w.sub.uid)} <span className="font-normal" style={{ color: 'var(--pg-dim)' }}>· {w.label}</span>
                      </span>
                      <span className="text-[11px] shrink-0" style={{ color: w.why === 'redone' ? '#f59e0b' : 'var(--pg-dim)' }}>
                        {w.why === 'redone' ? '↻ redone since you marked it Poor · ' : w.why === 'done' ? `${band ? `marked ${band}` : 'mark cleared'} just now · ` : ''}
                        handed in {fmtTs(handedInTime(work)) || 'just now'}
                      </span>
                    </div>
                    <p className="text-xs" style={{ color: 'var(--pg-muted)', whiteSpace: 'pre-wrap' }}>{text}</p>
                    <RubricRow label={w.label} value={band} onPick={code => pick(w, code)} />
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RubricRow({ label, value, onPick, redone = false }) {
  return (
    <div className="flex items-center gap-2 mt-2 flex-wrap">
      <span className="text-[11px] w-20 shrink-0" style={{ color: 'var(--pg-dim)' }}>{label}</span>
      {GRADE_SCALE.map(g => {
        const on = value === g.code;
        return (
          <button
            key={g.code}
            onClick={() => onPick(g.code)}
            title={`${g.name} — ${g.score}%`}
            className="text-[11px] font-bold px-2 py-1 rounded-md transition-opacity hover:opacity-80 min-w-[2rem]"
            style={on
              ? { backgroundColor: 'var(--pg-primary)', color: 'var(--pg-on-primary)' }
              : { backgroundColor: 'var(--pg-bg)', border: '1px solid var(--pg-border)', color: 'var(--pg-muted)' }}
          >
            {g.code}
          </button>
        );
      })}
      {/* The student has handed this in again since it was marked Poor. */}
      {redone && (
        <span className="text-[11px] font-semibold px-2 py-1 rounded-md" style={{ border: '1px solid #f59e0b', color: '#f59e0b' }}>
          ↻ redone since you marked it
        </span>
      )}
    </div>
  );
}

function GradingDetail({ view, sub, grade, onGrade }) {
  const dim  = { color: 'var(--pg-dim)' };
  const body = { color: 'var(--pg-muted)', whiteSpace: 'pre-wrap' };

  if (view === 'plots') {
    if (!sub.plot) return <p className="text-xs" style={dim}>No position plotted.</p>;
    const moved = sub.reflection && sub.reflection.newPosition !== sub.reflection.originalPosition;
    const placed = [
      typeof sub.plot.positionX === 'number' && `Economic: ${positionLabel(sub.plot.positionX)}`,
      typeof sub.plot.positionY === 'number' && `Political: ${positionLabel(sub.plot.positionY)}`,
    ].filter(Boolean);
    return (
      <p className="text-xs" style={{ color: 'var(--pg-muted)' }}>
        {placed.length ? placed.join('  ·  ') : 'No position plotted.'}
        {moved && (
          <span style={dim}>
            {'  '}→ moved to {positionLabel(sub.reflection.newPosition)} on reflection
          </span>
        )}
      </p>
    );
  }

  if (view === 'justifications') {
    return (
      <>
        {sub.plot?.justification
          ? <p className="text-xs" style={body}>{sub.plot.justification}</p>
          : <p className="text-xs" style={dim}>No justification written.</p>}
        <RubricRow label="Justification" value={grade?.justification}
          redone={redoneSinceMarked({ plot: sub.plot, reflection: sub.reflection, grade }, 'justification')}
          onPick={code => onGrade('justification', code)} />
      </>
    );
  }

  if (view === 'reflections') {
    const isDraft = sub.reflection?.draft === true;
    return (
      <>
        {isDraft && (
          <p className="text-[11px] mb-1 font-semibold" style={{ color: '#f59e0b' }}>
            Draft — autosaved, not submitted yet
          </p>
        )}
        {sub.reflection?.reflection
          ? <p className="text-xs" style={body}>{sub.reflection.reflection}</p>
          : <p className="text-xs" style={dim}>No reflection submitted.</p>}
        <RubricRow label="Reflection" value={grade?.reflection}
          redone={redoneSinceMarked({ plot: sub.plot, reflection: sub.reflection, grade }, 'reflection')}
          onPick={code => onGrade('reflection', code)} />
      </>
    );
  }

  // grades — the two pieces and what they come to. A piece with no band yet
  // is left out of the sum, not counted as zero: the same figure the student
  // sees, and the same one the Overall grade view is built from.
  const j = grade?.justification;
  const f = grade?.reflection;
  const part = (code, missing) => code
    ? `${code} (${scoreOf(code)})`
    : missing;
  return (
    <p className="text-xs" style={{ color: 'var(--pg-muted)' }}>
      Justification {part(j, sub.plot?.justification ? 'not marked yet' : 'not submitted, not marked')}
      {'  +  '}
      Reflection {part(f, sub.reflection?.reflection
        ? (sub.reflection.draft === true ? 'draft, not marked' : 'not marked yet')
        : 'not submitted, not marked')}
      {'  =  '}
      <span style={{ color: 'var(--pg-text)', fontWeight: 600 }}>
        {j && f ? `${scoreOf(j) + scoreOf(f)} ÷ 2 = ${readingMark(grade)}%` : markLabel(grade)}
      </span>
    </p>
  );
}

// Everything Political Gravity stores, as one JSON file the teacher keeps.
const BACKUP_COLLECTIONS = [
  'users', 'plots', 'pg_reflections', 'pg_grades', 'diplomaFlags', 'readingContent',
  'pg_final_projects', 'pg_final_reviews', 'pg_final_swings', 'pg_final_signals',
];
const BACKUP_SETTINGS    = ['global', 'masterReadings', 'consensus', 'publishedReadings', 'finalProject'];

async function exportEverything() {
  const [collections, settings] = await Promise.all([
    Promise.all(BACKUP_COLLECTIONS.map(name => getDocs(collection(db, name)))),
    Promise.all(BACKUP_SETTINGS.map(name => getDoc(doc(db, 'settings', name)))),
  ]);
  const data = {
    exportedAt: new Date().toISOString(),
    project: 'mcrae-assignments-ca',
    settings: Object.fromEntries(BACKUP_SETTINGS.map((name, i) =>
      [name, settings[i].exists() ? settings[i].data() : null])),
    ...Object.fromEntries(BACKUP_COLLECTIONS.map((name, i) => [name, rowsOf(collections[i])])),
  };
  const count = collections.reduce((n, s) => n + s.size, 0);
  downloadJson(`political-gravity-backup-${dateStamp()}.json`, data);
  return count;
}

function SettingsTab({ userEmail }) {
  const [backupState, setBackupState] = useState(null); // { ok, text }
  const [backingUp,   setBackingUp]   = useState(false);

  async function handleBackup() {
    setBackingUp(true);
    setBackupState(null);
    try {
      const count = await exportEverything();
      setBackupState({ ok: true, text: `Downloaded ${count} records. Keep the file somewhere safe — OneDrive is fine.` });
    } catch (err) {
      console.error('Backup failed:', err);
      setBackupState({ ok: false, text: err.code === 'permission-denied'
        ? 'Firestore refused part of the export (permissions). Nothing was downloaded.'
        : `Backup failed: ${err.message}` });
    } finally {
      setBackingUp(false);
    }
  }

  return (
    <>
      <h1 className="font-display font-bold text-xl mb-1" style={{ color: 'var(--pg-text)' }}>Settings</h1>
      <p className="text-sm mb-6" style={{ color: 'var(--pg-dim)' }}>Application and role management</p>

      <div className="space-y-4">
        {/* Backup */}
        <div className="rounded-2xl p-6" style={cardStyle}>
          <h2 className="font-semibold mb-1" style={{ color: 'var(--pg-text)' }}>💾 Backup</h2>
          <p className="text-sm mb-4" style={{ color: 'var(--pg-muted)' }}>
            Download every student’s positions, justifications, reflections, grades and Diploma Vault
            flags, plus the reading list and published readings, as one JSON file. Do this before a
            Reset, and every few weeks during the year.
          </p>
          <div className="flex items-center gap-4 flex-wrap">
            <button
              onClick={handleBackup}
              disabled={backingUp}
              className="text-sm font-semibold px-4 py-2 rounded-xl hover:opacity-80 transition-opacity disabled:opacity-50"
              style={btnPrimary}
            >
              {backingUp ? '⏳ Preparing…' : '⬇ Download backup'}
            </button>
            {backupState && (
              <span className="text-xs" role="status" style={{ color: backupState.ok ? '#22c55e' : '#ef4444' }}>
                {backupState.ok ? '✓' : '⚠'} {backupState.text}
              </span>
            )}
          </div>
        </div>

        {/* Student view */}
        <div className="rounded-2xl p-6" style={cardStyle}>
          <h2 className="font-semibold mb-1" style={{ color: 'var(--pg-text)' }}>👀 Student view</h2>
          <StudentViewCard />
        </div>

        {/* Merge two accounts */}
        <div className="rounded-2xl p-6" style={cardStyle}>
          <h2 className="font-semibold mb-1" style={{ color: 'var(--pg-text)' }}>🔀 Merge two accounts</h2>
          <AccountMerge />
        </div>

        {/* Role promotion */}
        <div className="rounded-2xl p-6" style={cardStyle}>
          <h2 className="font-semibold mb-1" style={{ color: 'var(--pg-text)' }}>🔑 Co-Teacher Access</h2>
          <p className="text-sm mb-4" style={{ color: 'var(--pg-muted)' }}>
            Promote a colleague by entering their <code style={{ color: 'var(--pg-primary)' }}>@rvschools.ab.ca</code> email.
            Their role is checked on every login.
          </p>
          <div className="flex gap-3">
            <input
              type="email"
              placeholder="colleague@rvschools.ab.ca"
              className="flex-1 rounded-xl px-4 py-2 text-sm focus:outline-none"
              style={{ backgroundColor: 'var(--pg-surface2)', border: '1px solid var(--pg-border)', color: 'var(--pg-text)' }}
            />
            <button className="text-sm font-semibold px-4 py-2 rounded-xl opacity-40 cursor-not-allowed" style={btnPrimary} disabled>
              Promote (coming soon)
            </button>
          </div>
        </div>

        {/* Account */}
        <div className="rounded-2xl p-6" style={cardStyle}>
          <h2 className="font-semibold mb-4" style={{ color: 'var(--pg-text)' }}>Account</h2>
          {[
            ['Email', userEmail],
            ['Role', 'Teacher'],
            ['Firebase project', 'mcrae-assignments-ca'],
          ].map(([k, v], i, arr) => (
            <div key={k} className="flex justify-between py-2.5 text-sm" style={i < arr.length - 1 ? { borderBottom: '1px solid var(--pg-border)' } : {}}>
              <span style={{ color: 'var(--pg-muted)' }}>{k}</span>
              <span style={{ color: k === 'Role' ? 'var(--pg-primary)' : 'var(--pg-text)', fontFamily: k === 'Firebase project' ? 'monospace' : undefined, fontSize: k === 'Firebase project' ? '11px' : undefined }}>
                {v}
              </span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

// ── Teacher dashboard ───────────────────────────────────────────────────────

export default function Teacher() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('Readings');

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: 'var(--pg-bg)' }}>
      <NavBar />

      {/* Tab nav */}
      <nav style={{ borderBottom: '1px solid var(--pg-border)', backgroundColor: 'var(--pg-surface)' }}>
        <div className="max-w-6xl mx-auto px-6 flex gap-2">
          {NAV_TABS.map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className="py-3 px-1 text-sm font-semibold border-b-2 transition-colors"
              style={{
                borderBottomColor: activeTab === tab ? 'var(--pg-primary)' : 'transparent',
                color: activeTab === tab ? 'var(--pg-text)' : 'var(--pg-dim)',
              }}
            >
              {tab}
            </button>
          ))}
        </div>
      </nav>

      <main className="flex-1 max-w-6xl mx-auto w-full px-6 py-8">
        {activeTab === 'Readings' && <ReadingsTab />}
        {activeTab === 'Archive'  && <ArchiveTab />}
        {activeTab === 'Grading'  && <GradingTab />}
        {activeTab === 'Final Project' && <FinalProjectAdmin />}
        {activeTab === 'Settings' && <SettingsTab userEmail={user?.email} />}
      </main>
    </div>
  );
}
