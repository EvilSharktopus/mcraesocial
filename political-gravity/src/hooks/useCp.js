// src/hooks/useCp.js
//
// Loading and saving for Defend 2040. Same rule as the reading page: nothing
// typed is trusted to one button. Every edit is mirrored to this device,
// autosaved a moment later, and the on-device copy is dropped only once
// Firestore confirms.
import { useCallback, useEffect, useRef, useState } from 'react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { CP, CP_SETTINGS_ID } from '../data/cp';

const AUTOSAVE_MS = 1200;
const RETRY_MS = 10_000;
const CLOCK_SKEW_MS = 10 * 60_000;

/** One document, live. { data, ready, denied }; data is null when there is none. */
export function useLiveDoc(col, id) {
  const path = col && id ? `${col}/${id}` : null;
  const [state, setState] = useState({ path: null, data: null, denied: false });
  useEffect(() => {
    if (!path) return;
    return onSnapshot(doc(db, path),
      snap => setState({ path, data: snap.exists() ? snap.data({ serverTimestamps: 'estimate' }) : null, denied: false }),
      err => { console.warn(`Could not read ${path}:`, err.code); setState({ path, data: null, denied: true }); });
  }, [path]);
  const ready = !!path && state.path === path;
  return { data: ready ? state.data : null, ready, denied: ready && state.denied };
}

/** Every document in a collection matching `filters`, each [field, op, value]. */
export function useLiveRows(col, filters, on = true) {
  const key = on ? JSON.stringify([col, filters]) : null;
  const [state, setState] = useState({ key: null, rows: [] });
  useEffect(() => {
    if (!key) return;
    const [name, where_] = JSON.parse(key);
    return onSnapshot(query(collection(db, name), ...where_.map(f => where(...f))),
      snap => setState({ key, rows: snap.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })) }),
      err => { console.warn(`Could not read ${name}:`, err.code); setState({ key, rows: [], denied: true }); });
  }, [key]);
  const ready = !!key && state.key === key;
  return { rows: ready ? state.rows : [], ready, denied: ready && !!state.denied };
}

export const useCpSettings = () => useLiveDoc(CP.settings, CP_SETTINGS_ID);

const readDraft = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const writeDraft = (key, fields) => { try { localStorage.setItem(key, JSON.stringify({ fields, at: Date.now() })); } catch { /* autosave still runs */ } };
const clearDraft = (key) => { try { localStorage.removeItem(key); } catch { /* ignore */ } };

/**
 * A form that saves itself. Mount it once the saved copy has loaded.
 *   initial   the saved fields
 *   savedAt   when they were saved (ms), to judge a draft against
 *   save      (changedFields) => Promise
 * Only the fields that changed are sent, so a second tab cannot put back an
 * old copy of something it never touched.
 */
export function useAutosave({ initial, savedAt = 0, draftKey, canWrite, save }) {
  const [start] = useState(() => {
    const draft = readDraft(draftKey);
    if (draft?.fields && draft.at >= savedAt - CLOCK_SKEW_MS) {
      return { fields: { ...initial, ...draft.fields }, dirty: Object.keys(draft.fields) };
    }
    return { fields: initial, dirty: [] };
  });
  const [fields, setFields] = useState(start.fields);
  const [state, setState] = useState(start.dirty.length ? 'unsaved' : 'idle');
  const latest = useRef(start.fields);
  const dirty = useRef(new Set(start.dirty));
  const timer = useRef(null);
  const chain = useRef(Promise.resolve());
  const flushRef = useRef(null);
  const env = useRef({ save, canWrite });
  useEffect(() => { env.current = { save, canWrite }; });

  const pickDirty = () => Object.fromEntries([...dirty.current].map(k => [k, latest.current[k]]));

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const job = async () => {
      if (!dirty.current.size || !env.current.canWrite) return;
      const sending = pickDirty();
      dirty.current = new Set();
      setState('saving');
      try {
        await env.current.save(sending);
        if (!dirty.current.size) { clearDraft(draftKey); setState('saved'); }
      } catch (err) {
        console.error('Defend 2040 autosave failed', err);
        for (const k of Object.keys(sending)) dirty.current.add(k);
        setState(err.code === 'permission-denied' ? 'refused' : 'error');
        timer.current = setTimeout(() => flushRef.current?.(), RETRY_MS);
      }
    };
    chain.current = chain.current.then(job, job);
    return chain.current;
  }, [draftKey]);
  useEffect(() => { flushRef.current = flush; }, [flush]);

  const schedule = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flushRef.current?.(), AUTOSAVE_MS);
  }, []);
  // A restored draft, or the project opening again, sends whatever is waiting.
  useEffect(() => { if (canWrite && dirty.current.size) schedule(); }, [canWrite, schedule]);

  useEffect(() => {
    const go = () => flushRef.current?.();
    const onVis = () => { if (document.visibilityState === 'hidden') go(); };
    window.addEventListener('pagehide', go);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pagehide', go);
      document.removeEventListener('visibilitychange', onVis);
      go();
    };
  }, []);

  const edit = useCallback((patch) => {
    if (!env.current.canWrite) return;
    const change = typeof patch === 'function' ? patch(latest.current) : patch;
    latest.current = { ...latest.current, ...change };
    for (const k of Object.keys(change)) dirty.current.add(k);
    writeDraft(draftKey, pickDirty());
    setFields(latest.current);
    setState('unsaved');
    schedule();
  }, [draftKey, schedule]);

  return { fields, edit, state, flush };
}

export const SAVE_TEXT = {
  idle: 'Saves as you go', unsaved: 'Not saved yet', saving: 'Saving…', saved: 'Saved',
  error: 'Not saved. It’s kept on this device and will try again.',
  refused: 'Not saved, because this part is closed. It’s kept on this device.',
};
