import type { Issue } from './grammar';

// Turns the AI's answer into highlights. Anything not found word for word in the transcript is ignored.
export function locate(text: string, answer: string): Issue[] {
  let list: { wrong?: string; correction?: string; why?: string; type?: string }[];
  const seen = new Map<string, number>(); // so a repeated mistake highlights each time
  try { list = JSON.parse(answer.slice(answer.indexOf('['), answer.lastIndexOf(']') + 1)); } catch { throw new Error('unreadable answer'); }
  return list.flatMap(item => {
    if (typeof item?.wrong !== 'string' || typeof item?.correction !== 'string') return [];
    const key = item.wrong.trim().toLowerCase();
    const at = text.toLowerCase().indexOf(key, seen.get(key) ?? 0);
    if (at < 0) return [];
    seen.set(key, at + 1);
    const a = [...text.slice(at, at + item.wrong.trim().length).matchAll(/\S+/g)];
    const b = item.correction.trim().split(/\s+/);
    // Highlight only the words that change.
    let i = 0, j = 0;
    while (i < a.length && i < b.length && a[i][0] === b[i]) i++;
    while (j < a.length - i && j < b.length - i && a[a.length - 1 - j][0] === b[b.length - 1 - j]) j++;
    if (i === a.length && i === b.length) return [];
    if (a.length - j === i) { if (i > 0) i--; else j--; }
    const words = a.slice(i, a.length - j);
    if (!words.length) return [];
    const start = at + words[0].index!, end = at + words[words.length - 1].index! + words[words.length - 1][0].length;
    return [{ start, end, original: text.slice(start, end), correction: b.slice(i, b.length - j).join(' '), type: 'AI check', vocab: item.type === 'vocabulary', why: String(item.why ?? ''), example: '' }];
  });
}
