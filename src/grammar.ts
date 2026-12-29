export type Issue = { start: number; end: number; original: string; correction: string; type: string; why: string; example: string; vocab?: boolean };

const bare = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');
const FILLERS = new Set(['um', 'uh', 'er', 'erm', 'hmm', 'mm']);
const set = (s: string) => new Set(s.split(' '));
const ARTICLES = set('a an the');
const PREPS = set('in on at to for of from with by about into since during');
const MODALS = set('can could will would shall should may might must');
const PRONOUNS = set('i me my he him his she her we us our they them their it its');
const AGREE = set('is are am was were has have do does');

const RULES: Record<string, [string, string]> = {
  'Word order': ['These words usually go in a different order.', 'I don’t know where she lives.'],
  Articles: ['Check whether this noun needs “a”, “an”, “the” or no article.', 'She is a teacher.'],
  Prepositions: ['A different preposition is usual here.', 'I arrived at the station on Monday.'],
  'Modal verbs': ['After a modal verb, use the base form of the verb.', 'He can swim.'],
  Pronouns: ['Check which pronoun form is needed here.', 'She gave the book to him.'],
  'Subject–verb agreement': ['The verb needs to match its subject.', 'My brother works in a bank.'],
  'Endings with -s': ['Check the -s ending: plural nouns need it, and so do present verbs after he, she or it.', 'She works with two doctors.'],
  'Verb tense or form': ['Check the tense or form of the verb.', 'Yesterday I went home.'],
  'Suggested change': ['The checker suggests different wording. Ask your teacher if you are unsure.', ''],
};

function classify(a: string[], b: string[]) {
  const all = [...a, ...b];
  const only = (s: Set<string>) => all.length > 0 && all.every(w => s.has(w));
  if (a.length > 1 && [...a].sort().join() === [...b].sort().join()) return 'Word order';
  if (only(ARTICLES)) return 'Articles';
  if (only(PREPS)) return 'Prepositions';
  if (all.some(w => MODALS.has(w))) return 'Modal verbs';
  if (only(PRONOUNS)) return 'Pronouns';
  if (all.some(w => AGREE.has(w))) return 'Subject–verb agreement';
  if (a.length === 1 && b.length === 1) {
    const [x, y] = [a[0], b[0]].sort((p, q) => p.length - q.length);
    if (y === x + 's' || y === x + 'es') return 'Endings with -s';
    if (x.slice(0, 3) === y.slice(0, 3)) return 'Verb tense or form';
  }
  return 'Suggested change';
}

// Longest common subsequence: find which words the checker changed.
export function compare(said: string, fixed: string): Issue[] {
  const words = (s: string) => [...s.matchAll(/\S+/g)].map(m => ({ w: bare(m[0]), raw: m[0], at: m.index! })).filter(t => t.w);
  const a = words(said).filter((t, i, l) => !FILLERS.has(t.w) && t.w !== l[i + 1]?.w);
  const b = words(fixed);
  const n = a.length, m = b.length;
  if (!n || !m) return [];
  const L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    L[i][j] = a[i].w === b[j].w ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const edits: [number, number, number, number][] = [];
  let i = 0, j = 0, changed = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i].w === b[j].w) { i++; j++; continue; }
    const i0 = i, j0 = j;
    while ((i < n || j < m) && !(i < n && j < m && a[i].w === b[j].w)) {
      if (j >= m || (i < n && L[i + 1][j] >= L[i][j + 1])) i++; else j++;
    }
    changed += Math.max(i - i0, j - j0);
    edits.push([i0, i, j0, j]);
  }
  // A heavy rewrite is not reliable feedback, so show nothing for that sentence.
  if (changed > 3 && changed > n * 0.4) return [];
  return edits.map(([i0, i1, j0, j1]) => {
    const type = classify(a.slice(i0, i1).map(t => t.w), b.slice(j0, j1).map(t => t.w));
    // Include a neighbouring word so that missing words can be tapped.
    if (i0 === i1) { if (i0 > 0) { i0--; j0--; } else { i1++; j1++; } }
    const start = a[i0].at, end = a[i1 - 1].at + a[i1 - 1].raw.length;
    return { start, end, original: said.slice(start, end), correction: b.slice(j0, j1).map(t => t.raw).join(' '), type, why: RULES[type][0], example: RULES[type][1] };
  });
}

export const sentences = (text: string) => text.match(/[^.!?]+[.!?]*\s*/g) ?? [];

// Direct rule for a very common learner mistake: a present verb with a finished past time.
const PAST: Record<string, string> = Object.fromEntries(
  ('play:played walk:walked watch:watched work:worked visit:visited study:studied want:wanted need:needed talk:talked cook:cooked clean:cleaned listen:listened start:started finish:finished travel:travelled stay:stayed help:helped call:called open:opened close:closed live:lived like:liked arrive:arrived ' +
   'go:went goes:went eat:ate see:saw have:had has:had do:did does:did make:made take:took come:came get:got buy:bought meet:met give:gave write:wrote drink:drank sleep:slept speak:spoke find:found think:thought leave:left feel:felt ' +
   'plays:played walks:walked watches:watched works:worked visits:visited studies:studied wants:wanted needs:needed').split(' ').map(p => p.split(':')));
const WHEN = /\b(yesterday|last (night|week|month|year|summer|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|ago)\b/i;

export function pastTense(sentence: string): Issue[] {
  const found: Issue[] = [];
  // Look at each clause separately, so a past time in one does not affect another.
  for (const clause of sentence.matchAll(/(?:(?!\b(?:and|but|because|so)\b)[^,;])+/gi)) {
    if (!WHEN.test(clause[0])) continue;
    for (const m of clause[0].matchAll(/\b(I|you|we|they|he|she)\s+([a-z]+)\b/gi)) {
      const past = PAST[m[2].toLowerCase()];
      // Questions and forms such as "did you play" or "let they go" are left alone.
      if (!past || /\b(did|didn't|didn’t|do|does|can|could|will|would|should|must|might|may|let|make|made)\b/i.test(clause[0].slice(0, m.index))) continue;
      const start = clause.index! + m.index! + m[0].length - m[2].length;
      found.push({ start, end: start + m[2].length, original: m[2], correction: past, type: 'Verb tense or form', why: 'This happened at a finished time in the past, so use the past form of the verb.', example: 'Yesterday I played football.' });
    }
  }
  return found;
}

export const apply = (s: string, list: Issue[]) => [...list].reverse().reduce((t, x) => t.slice(0, x.start) + x.correction + t.slice(x.end), s);
