import type { Issue } from './grammar';

type Rule = [RegExp, (m: RegExpExecArray) => string, string, string, string];
const VERB: Record<string, string> = {
  make: 'make makes made making', do: 'do does did doing', take: 'take takes took taking', have: 'have has had having',
  tell: 'tell tells told telling', say: 'say says said saying', ask: 'ask asks asked asking', miss: 'miss misses missed missing',
  lose: 'lose loses lost losing', open: 'open opens opened opening', close: 'close closes closed closing', 'turn on': 'turn-on turns-on turned-on turning-on',
  'turn off': 'turn-off turns-off turned-off turning-off', gain: 'gain gains gained gaining', win: 'win wins won winning',
  teach: 'teach teaches taught teaching', learn: 'learn learns learned learning', lend: 'lend lends lent lending', borrow: 'borrow borrows borrowed borrowing',
  ride: 'ride rides rode riding', drive: 'drive drives drove driving',
};
const forms = (v: string) => VERB[v].split(' ').map(f => f.replace('-', ' '));
const DET = '(?:(?:a|an|the|my|your|his|her|our|their|some|many|any|this|that) )?';
const keepCase = (from: string, to: string) => from[0] === from[0].toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to;

// Wrong verb + noun: the verb is replaced, keeping its tense.
const pair = (bad: string, nouns: string, good: string, example: string): Rule => [
  new RegExp(`\\b(${forms(bad).join('|')})( ${DET}(?:${nouns}))\\b`, 'gi'),
  m => keepCase(m[1], forms(good)[forms(bad).indexOf(m[1].toLowerCase())]) + m[2],
  'Word combination', `With this noun, English normally uses “${good}”, not “${bad}”.`, example,
];
// Fixed wording: group 1 is kept and the rest is replaced.
const phrase = (re: string, to: string, type: string, why: string, example: string): Rule =>
  [new RegExp(`\\b${re}\\b`, 'gi'), m => m[0].replace(new RegExp(re, 'i'), to), type, why, example];

const RULES: Rule[] = [
  pair('make', 'homework|housework|exercises?|sports?|shopping|the dishes', 'do', 'I do my homework after dinner.'),
  pair('do', 'mistakes?|decisions?|noise|effort|phone call|cakes?|suggestions?|plans?|friends|money|progress', 'make', 'Everyone makes mistakes.'),
  pair('make', 'photos?|pictures?|shower|exam', 'take', 'She took a photo.'),
  pair('make', 'party', 'have', 'We had a party.'),
  pair('make', 'questions?', 'ask', 'Can I ask a question?'),
  pair('say', 'lies?|truth|joke|story', 'tell', 'He told a joke.'),
  pair('lose', 'bus|train|flight', 'miss', 'I missed the bus.'),
  pair('open', 'lights?|tv|television|radio', 'turn on', 'Turn on the light.'),
  pair('close', 'lights?|tv|television|radio', 'turn off', 'Turn off the TV.'),
  pair('win', 'knowledge|experience|weight', 'gain', 'I gained experience there.'),
  pair('learn', 'me|him|us|them', 'teach', 'She taught me English.'),
  pair('borrow', 'me', 'lend', 'Can you lend me a pen?'),
  pair('drive', 'bike|bicycle|motorbike|horse', 'ride', 'I ride my bike.'),
  phrase('(married) with', '$1 to', 'Preposition with a word', 'We say “married to”.', 'She is married to a doctor.'),
  phrase('(depends?|depended) of', '$1 on', 'Preposition with a word', 'We say “depend on”.', 'It depends on the weather.'),
  phrase('(discuss(?:es|ed|ing)?) about', '$1', 'Preposition with a word', '“Discuss” needs no “about”.', 'We discussed the plan.'),
  phrase('(interested) (?:on|for|with|about)', '$1 in', 'Preposition with a word', 'We say “interested in”.', 'I am interested in art.'),
  phrase('(good|bad) in (english|math|maths|cooking|drawing|speaking|writing|sports?|football)', '$1 at $2', 'Preposition with a word', 'For skills we say “good at” or “bad at”.', 'He is good at cooking.'),
  phrase('(strong|big) (rain)', 'heavy $2', 'Word combination', 'We say “heavy rain”.', 'There was heavy rain.'),
  phrase('according to me', 'in my opinion', 'Natural expression', '“According to” is used for other people or sources.', 'In my opinion, it is too long.'),
  phrase('in the other hand', 'on the other hand', 'Idiom', 'The idiom uses “on”.', 'On the other hand, it is cheap.'),
  phrase('in my point of view', 'from my point of view', 'Idiom', 'The expression uses “from”.', 'From my point of view, he is right.'),
  phrase('piece of the cake', 'piece of cake', 'Idiom', 'The idiom for “very easy” has no “the”.', 'The test was a piece of cake.'),
  phrase('(am|is|are|was|were|very) (interesting) in', '$1 interested in', 'Adjective choice', '“Interested” describes how you feel.', 'I am interested in history.'),
  // Adjective used as an adverb, only at the end of a clause.
  [/\b(?:speaks?|spoke|speaking|works?|worked|drives?|drove|sings?|sang|plays?|played|runs?|ran|writes?|wrote)(?: english| arabic| french| football)?(?: very)? (good|fluent|quick|slow|careful|bad|easy|perfect|beautiful)(?=\s*(?:[.,!?]|$))/gi,
    m => m[0].slice(0, -m[1].length) + ({ good: 'well', easy: 'easily', beautiful: 'beautifully' }[m[1].toLowerCase()] ?? m[1] + 'ly'),
    'Adjective or adverb', 'To describe how someone does something, use an adverb.', 'She speaks English well.'],
];

export function vocabulary(sentence: string): Issue[] {
  return RULES.flatMap(([re, fix, type, why, example]) => [...sentence.matchAll(re)].map(m => ({
    start: m.index!, end: m.index! + m[0].length, original: m[0], correction: fix(m as RegExpExecArray), type, why, example, vocab: true,
  })));
}
