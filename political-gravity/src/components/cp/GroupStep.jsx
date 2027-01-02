// src/components/cp/GroupStep.jsx
// One student makes a group and adds the others. Everyone they add sees it
// straight away. The class list carries who is already taken, and every
// change to a group is written together with it, so nobody ends up in two.
import { useState } from 'react';
import { deleteField, doc, runTransaction, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { COUNTRY_IDS, CP, countryOf, freeOn, isFull } from '../../data/cp';
import { Line } from './bits';

const groupRef = (id) => doc(db, CP.groups, id);
const listRef = (id) => doc(db, CP.lists, id);
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function MakeGroup({ list, uid, run }) {
  const make = () => run(() => runTransaction(db, async (tx) => {
    const now = (await tx.get(listRef(list.id))).data();
    if (now.taken?.[uid]) throw new Error('You’re already in a group. Reload the page to see it.');
    const id = crypto.randomUUID(), name = now.names[uid];
    tx.set(groupRef(id), {
      name: `${name}'s group`, classKey: now.classKey, list: list.id, createdBy: uid,
      memberUids: [uid], names: { [uid]: name }, countries: {}, typed: [],
    });
    tx.update(listRef(list.id), { [`taken.${uid}`]: id, last: { uid, groupId: id } });
  }));
  return (
    <div className="cp-card cp-stack" style={{ maxWidth: 560 }}>
      <h1>Get into a group</h1>
      <p>Groups have two to five people. One person makes the group and adds everyone else.</p>
      <p>If someone else is making yours, wait here. This page changes as soon as they add you.</p>
      <button type="button" className="cp-btn p" onClick={make}>Make a group</button>
    </div>
  );
}

export function EditGroup({ group, list, uid, run }) {
  const [typing, setTyping] = useState('');
  const free = freeOn(list);
  const typed = group.typed ?? [];
  const full = isFull(group);
  const alone = group.memberUids.length === 1 && !typed.length && !countryOf(group, uid);

  const change = (fn) => run(() => runTransaction(db, async (tx) => {
    const g = (await tx.get(groupRef(group.id))).data(), l = (await tx.get(listRef(list.id))).data();
    fn(tx, g, l);
  }).catch(err => {
    // Two groups reaching for one person: the second is refused.
    throw err.code === 'permission-denied' ? new Error('That didn’t save. Someone else may have just added them. Check the list and try again.') : err;
  }));
  const add = (u) => change((tx, g, l) => {
    if (l.taken?.[u]) throw new Error(`${l.names[u]} is already in a group.`);
    if (isFull(g)) throw new Error('Your group is full.');
    tx.update(groupRef(group.id), { memberUids: [...g.memberUids, u], [`names.${u}`]: l.names[u] });
    tx.update(listRef(list.id), { [`taken.${u}`]: group.id, last: { uid: u, groupId: group.id } });
  });
  const remove = (u) => change((tx, g, l) => {
    if (countryOf(g, u)) throw new Error('They’ve chosen a country, so only Mr. McRae can move them now.');
    tx.update(groupRef(group.id), { memberUids: g.memberUids.filter(x => x !== u), [`names.${u}`]: deleteField() });
    // Someone from another class isn't on this list, so there is nothing to free.
    if (l.taken?.[u]) tx.update(listRef(list.id), { [`taken.${u}`]: deleteField(), last: { uid: u, groupId: group.id } });
  });
  const removeGroup = () => change((tx) => {
    tx.delete(groupRef(group.id));
    tx.update(listRef(list.id), { [`taken.${uid}`]: deleteField(), last: { uid, groupId: group.id } });
  });
  const type = (e) => {
    e.preventDefault();
    const name = typing.trim();
    if (!name) return;
    run(async () => {
      if (free.some(f => same(f.name, name))) throw new Error(`${name} is on the list. Choose them there, or add a last initial if it’s someone else.`);
      if (typed.some(t => same(t, name))) throw new Error(`${name} is already in your group.`);
      await updateDoc(groupRef(group.id), { typed: [...typed, name] });
      setTyping('');
    });
  };
  const untype = (name) => run(() => updateDoc(groupRef(group.id), { typed: typed.filter(t => t !== name) }));

  return (
    <section className="cp-card cp-stack">
      <h2>Your group</h2>
      <ul>
        {group.memberUids.map(u => (
          <li key={u} className="cp-row" style={{ minHeight: 44 }}>
            <b>{u === uid ? 'You' : group.names?.[u] || 'A classmate'}</b>
            {u !== uid && !countryOf(group, u) && <button type="button" className="cp-link" aria-label={`Remove ${group.names?.[u]}`} onClick={() => remove(u)}>Remove</button>}
          </li>
        ))}
        {typed.map(t => (
          <li key={t} className="cp-row" style={{ minHeight: 44 }}>
            <b>{t}</b><span className="cp-mut">Waiting for Mr. McRae to connect them</span>
            <button type="button" className="cp-link" aria-label={`Remove ${t}`} onClick={() => untype(t)}>Remove</button>
          </li>
        ))}
      </ul>
      {full ? <p className="cp-mut">Your group is full. {COUNTRY_IDS.length} is the most, one for each country.</p> : (
        <>
          <div>
            <span className="cp-lab">Add from your class</span>
            {free.length
              ? <div className="cp-row">{free.map(f => <button key={f.uid} type="button" className="cp-btn s" aria-label={`Add ${f.name}`} onClick={() => add(f.uid)}>{f.name}</button>)}</div>
              : <p className="cp-mut">Everyone on your class list is in a group.</p>}
          </div>
          <form className="cp-row" style={{ alignItems: 'flex-end' }} onSubmit={type}>
            <div style={{ flex: '1 1 220px', maxWidth: 360 }}>
              <Line label="Not on the list? Type their first name and last initial" value={typing} maxLength={30} onChange={setTyping} />
            </div>
            <button type="submit" className="cp-btn" disabled={!typing.trim()}>Add</button>
          </form>
        </>
      )}
      {alone && <button type="button" className="cp-link" onClick={removeGroup}>Delete this group so someone else can add you</button>}
    </section>
  );
}
