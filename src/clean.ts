// Natural speech (um, well, you know, repeated words) is never a mistake.
// Each match is replaced by spaces of the same length, so highlight positions stay correct.
const blank = (m: string) => ' '.repeat(m.length);
export const mask = (s: string) => s
  .replace(/\b(um+|uh+|erm?|hmm+|mm+|ah+)\b[,.…]*/gi, blank)
  .replace(/(?<=(^|[,.!?…])\s*)(well|so|okay|ok|like|you know|i mean|you see|actually|if you ask me|let me think|let me see|how can i say)\s*(,|…|\.\.\.)/gi, blank)
  .replace(/,\s*(you know|i mean|like)(?=\s*[,.!?])/gi, blank)
  .replace(/\b([\p{L}']+)[,…-]*\s+(?=\1\b)/giu, blank);

const plain = (s: string) => mask(s).toLowerCase().replace(/’/g, "'").replace(/[^\p{L}\p{N}']+/gu, ' ').trim();
export const onlyNoise = (original: string, correction: string) => plain(original) === plain(correction);
export const tidy = (s: string) => mask(s).replace(/\s+/g, ' ').replace(/ ([,.!?])/g, '$1').trim().replace(/^./, c => c.toUpperCase());
