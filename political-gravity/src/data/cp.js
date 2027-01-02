// src/data/cp.js
//
// Defend 2040, the Social 30-1 country project. Students work in groups of
// two to five, each with a different country: read its article, map its
// swings, settle a 2040 position, then defend it out loud while the others
// question them and write down the answers. Everything the student pages and
// the teacher tab have to agree on lives here.

export const CP = {
  settings:  'pg_cp_settings',   // main              teacher writes: who it is open to
  groups:    'pg_cp_groups',     // {groupId}         teacher or the student who made it; members claim a country
  lists:     'pg_cp_lists',      // {listId}          one per class: who students can add, and who is taken
  work:      'pg_cp_work',       // {uid}_{country}   one student's map, position, questions
  notes:     'pg_cp_notes',      // {random}          a highlight saved for the project
  answers:   'pg_cp_answers',    // {group}_{asker}_{speaker}
  groupWork: 'pg_cp_group_work', // {groupId}         the spectrum and the two debates
  marks:     'pg_cp_marks',      // {uid}             teacher writes; student reads once released
};
export const CP_SETTINGS_ID = 'main';

export const COUNTRIES = {
  canada: { name: 'Canada', the: 'Canada' },
  usa:    { name: 'USA',    the: 'the USA' },
  china:  { name: 'China',  the: 'China' },
  russia: { name: 'Russia', the: 'Russia' },
  eu:     { name: 'EU',     the: 'the EU' },
};
export const COUNTRY_IDS = Object.keys(COUNTRIES);

// What a saved highlight is for. The key is stored; the label is shown.
export const PURPOSES = { history: 'History', future: '2040', ideology: 'Ideology', question: 'Question' };
export const PURPOSE_IDS = Object.keys(PURPOSES);

export const CP_STEPS = ['Read', 'Map', 'Prepare', 'Defend'];
export const DIRECTIONS = ['Yes', 'Partly', 'No'];

// The two rules each group debates. A rule passes only if every country signs.
export const RULES = {
  ai:      { title: 'AI', text: 'There should be a UN body that writes binding rules that keep all AI development safe for humanity.' },
  climate: { title: 'Climate', text: 'Governments must transition away from gasoline-powered vehicles by 2050.' },
};
export const RULE_IDS = Object.keys(RULES);

export const MARK_PARTS = [
  { id: 'prep',     label: 'Preparation', out: 20, hint: 'A finished map, a clear 2040 position and two questions for each of the others, done before the defence.' },
  { id: 'defend',   label: 'Defending',   out: 40, hint: 'Evidence from the history, ideologies used correctly, and answers that deal with the question asked.' },
  { id: 'question', label: 'Questioning', out: 25, hint: 'Questions that go after a weak spot, fair records, and a reason behind each rating.' },
  { id: 'group',    label: 'Group work',  out: 15, hint: 'The spectrum and the two debates. Shared by the whole group.', shared: true },
];
export const marksTotal = (m) => {
  const given = MARK_PARTS.filter(p => typeof m?.[p.id] === 'number');
  return given.length ? { got: given.reduce((s, p) => s + m[p.id], 0), out: given.reduce((s, p) => s + p.out, 0) } : null;
};

export const workId = (uid, country) => `${uid}_${country}`;
export const answerId = (groupId, asker, speaker) => `${groupId}_${asker}_${speaker}`;

export const blankPosition = { text: '', e: 0, p: 0, ideologies: [], gain: '', lose: '', good: '', why: '', ev: [] };
export const blankWork = (article) => ({
  swings: (article?.swings ?? []).map(s => ({ ...s, e: 0, p: 0, ev: [] })),
  position: blankPosition,
  questions: {},
});
// A saved project on top of a blank one, so a field added later is never missing.
export const readWork = (data, article) => {
  const blank = blankWork(article);
  return {
    swings: data?.swings?.length ? data.swings : blank.swings,
    position: { ...blank.position, ...(data?.position ?? {}) },
    questions: data?.questions ?? {},
  };
};

// ── Groups students make ──
// Students can't read the roster, so each class has a list of first names
// they can. A typed name holds a place until the teacher connects it to an
// account, which can be in any class.
export const listIdOf = (classKey) => classKey.replace(/[^A-Za-z0-9-]+/g, '_');
export const seatsUsed = (group) => group.memberUids.length + (group.typed?.length ?? 0);
export const isFull = (group) => seatsUsed(group) >= COUNTRY_IDS.length;
export const freeOn = (list) => (list?.uids ?? []).filter(u => !list.taken?.[u])
  .map(uid => ({ uid, name: list.names?.[uid] || 'Student' })).sort((a, b) => a.name.localeCompare(b.name));

// Members of a group who have a country, in the order they speak.
export const speakers = (group) => COUNTRY_IDS
  .filter(c => group?.countries?.[c])
  .map(c => ({ country: c, uid: group.countries[c], name: group.names?.[group.countries[c]] || 'Student' }));
export const countryOf = (group, uid) => COUNTRY_IDS.find(c => group?.countries?.[c] === uid) ?? null;

const filled = (s) => String(s ?? '').trim() !== '';
export const placedCount = (work) => (work?.swings ?? []).filter(s => s.e && s.p).length;
export const questionCount = (work, others) => others.reduce((n, c) =>
  n + ['main', 'backup'].filter(k => filled(work?.questions?.[c]?.[k])).length, 0);
// Extra questions, for a group with fewer people to ask them.
export const extraCount = (work, others) => others.reduce((n, c) => n + (work?.questions?.[c]?.more ?? []).filter(filled).length, 0);
export const answerDone = (a) => filled(a?.question) && filled(a?.answer) && !!a?.rating && filled(a?.why) && filled(a?.link);

// Everyone answers four questions, whatever the size of their group. In a
// group of five that is one from each of the others; in a smaller one the
// group decides who asks more than one. The first question sits on the record
// itself and the rest in `more`, so one person's questions to one speaker stay
// one document, with one verdict from the speaker on all of it.
export const QUESTIONS_EACH = COUNTRY_IDS.length - 1;
export const exchanges = (a) => (a ? [{ question: a.question, answer: a.answer }, ...(a.more ?? [])] : [])
  .filter(x => filled(x.question) || filled(x.answer));
export const askedCount = (records) => records.flatMap(exchanges).filter(x => filled(x.question) && filled(x.answer)).length;
const NUMBER = ['No', 'One', 'Two', 'Three', 'Four', 'Five'];
// What a smaller group has to sort out between them, or '' for a full one.
export function shareNote(people) {
  const askers = people - 1, extra = QUESTIONS_EACH - askers;
  if (extra <= 0 || askers < 1) return '';
  return askers === 1
    ? `Everyone answers ${NUMBER[QUESTIONS_EACH].toLowerCase()} questions. There are two of you, so you ask all ${NUMBER[QUESTIONS_EACH].toLowerCase()}.`
    : `Everyone answers ${NUMBER[QUESTIONS_EACH].toLowerCase()} questions. ${NUMBER[askers]} of you ask each person, so decide together who asks the ${extra === 1 ? 'extra question' : `${NUMBER[extra].toLowerCase()} extra questions`}.`;
}

// ── Highlights ──
// The stretches of the article a note covers. A stretch whose words have
// moved (the article was edited) is looked for again in its block.
export function locate(note, blocks) {
  return (note.segs ?? []).map(({ b, s, e, t }) => {
    const text = blocks[b]?.[1] ?? '';
    if (!t || text.slice(s, e) === t) return { b, s, e };
    const at = text.indexOf(t);
    return at < 0 ? null : { b, s: at, e: at + t.length };
  }).filter(Boolean);
}

// Students into as few groups as possible, none over five, as even as they go.
export function splitIntoGroups(uids, rand = Math.random) {
  const pool = [...uids];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const count = Math.ceil(pool.length / COUNTRY_IDS.length);
  const groups = Array.from({ length: count }, () => []);
  pool.forEach((u, i) => groups[i % count].push(u));
  return groups;
}

// What a debate came to, from the votes cast after it.
export function ruleResult(people, last) {
  const against = people.filter(p => last?.[p.country] === -1).map(p => COUNTRIES[p.country].name);
  const left = people.filter(p => !last?.[p.country]).length;
  if (against.length) return `The rule fails. ${new Intl.ListFormat('en').format(against)} refused.`;
  return left ? `${left} still to vote after the debate.` : 'The rule passes. Every country signed.';
}
