import { useEffect, useRef, useState } from 'react';
import { Issue, apply, compare, pastTense, sentences } from './grammar';
import { vocabulary } from './vocab';
import { locate } from './context';
import { mask, onlyNoise, tidy } from './clean';
import './feedback.css';

export default function Feedback({ text }: { text: string }) {
  const [issues, setIssues] = useState<Issue[]>([]);
  const [checking, setChecking] = useState(true);
  const [backup, setBackup] = useState(false);
  const [note, setNote] = useState('');
  const [open, setOpen] = useState<{ i: number; top: number; left: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // Main check: the online AI reads the speech in blocks, with the previous block as context.
  useEffect(() => {
    const stop = new AbortController();
    setIssues([]); setOpen(null); setChecking(true); setBackup(false); setNote('');
    const blocks = [''];
    for (const s of sentences(text)) {
      if (blocks[blocks.length - 1].length + s.length > 3000) blocks.push('');
      blocks[blocks.length - 1] += s;
    }
    const ask = async (body: string) => {
      const res = await fetch('/api/check', { method: 'POST', body: JSON.stringify({ text: body }), signal: stop.signal });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      return data.answer as string;
    };
    (async () => {
      let offset = 0;
      for (const [i, block] of blocks.entries()) {
        const body = (i ? blocks[i - 1] : '') + block;
        const answer = await ask(body).catch(() => ask(body));
        // Only mistakes found in this block are kept, not those in the context before it.
        const found = locate(block, answer).map(x => ({ ...x, start: x.start + offset, end: x.end + offset }));
        setIssues(old => [...old, ...found]);
        offset += block.length;
      }
      setChecking(false);
    })().catch(() => { if (!stop.signal.aborted) { setIssues([]); setBackup(true); } });
    return () => stop.abort();
  }, [text]);

  // Backup, only if the online check fails: the smaller on-device checks.
  useEffect(() => {
    if (!backup) return;
    setNote('The full check is unavailable, so a basic check is being used. It will miss more mistakes.');
    const list = sentences(text);
    const worker = new Worker(new URL('./grammarWorker.ts', import.meta.url), { type: 'module' });
    const fail = () => { setNote('The mistakes could not be checked. Ask your teacher to check.'); setChecking(false); worker.terminate(); };
    worker.onerror = fail;
    worker.onmessage = ({ data }) => {
      if (data.type === 'error') fail();
      if (data.type === 'done') { setChecking(false); worker.terminate(); }
      if (data.type === 'fixed') {
        const offset = list.slice(0, data.index).join('').length;
        const said = mask(list[data.index]);
        const rules = pastTense(said);
        const extra = compare(said, data.text).filter(x => !rules.some(r => x.start < r.end && r.start < x.end));
        const found = [...rules, ...vocabulary(said), ...extra].map(x => ({ ...x, start: x.start + offset, end: x.end + offset }));
        setIssues(old => [...old, ...found]);
      }
    };
    worker.postMessage(list.map(s => mask(s).replace(/\s+/g, ' ')));
    return () => worker.terminate();
  }, [backup, text]);

  // Overlapping mistakes share one highlight.
  const groups: { start: number; end: number; list: Issue[] }[] = [];
  const all = [...issues].filter(x => !onlyNoise(x.original, x.correction)).sort((a, b) => a.start - b.start);
  for (const x of all) {
    const g = groups[groups.length - 1];
    if (g && x.start < g.end) { g.list.push(x); g.end = Math.max(g.end, x.end); }
    else groups.push({ start: x.start, end: x.end, list: [x] });
  }

  // The speaker's own sentence with every highlighted correction applied.
  const corrected = (g: { start: number }) => {
    let at = 0;
    for (const s of sentences(text)) {
      if (g.start < at + s.length) {
        const used: Issue[] = [];
        for (const x of [...all].sort((a, b) => (b.end - b.start) - (a.end - a.start)))
          if (x.start >= at && x.end <= at + s.length && !used.some(u => x.start < u.end + at && u.start + at < x.end))
            used.push({ ...x, start: x.start - at, end: x.end - at });
        return tidy(apply(s, used.sort((a, b) => a.start - b.start)));
      }
      at += s.length;
    }
    return '';
  };

  const toggle = (i: number, el: HTMLElement) =>
    setOpen(open?.i === i ? null : { i, top: el.offsetTop + el.offsetHeight + 10, left: Math.min(el.offsetLeft + el.offsetWidth / 2, (box.current?.clientWidth ?? 300) - 24) });

  let at = 0;
  const marked = groups.flatMap((g, i) => {
    const kind = g.list.some(x => x.vocab || x.type === 'Suggested change') ? 'mark vocab' : 'mark';
    const part = [text.slice(at, g.start), <button key={g.start} className={kind} aria-expanded={open?.i === i} onClick={e => toggle(i, e.currentTarget)}>{text.slice(g.start, g.end)}</button>];
    at = g.end;
    return part;
  });
  const shown = open ? groups[open.i] : undefined;

  return (
    <>
      {checking && <p className="working" role="status">Checking your English…</p>}
      {groups.length > 0 && <p className="legend"><span className="dot" />Grammar <span className="dot vocab" />Vocabulary <span>Tap a highlight</span></p>}
      <div className="transcript" ref={box}>
        {marked}{text.slice(at)}
        {open && shown && <div className="bubble" style={{ top: open.top }}>
          <i style={{ left: open.left }} />
          {shown.list.filter((x, i, l) => !l.some((y, j) => j !== i && y.start <= x.start && y.end >= x.end && (y.end - y.start > x.end - x.start || j < i))).map((x, i) => <dl key={i}>
            <dt>You said</dt><dd className="said">{x.original}</dd>
            <dt>Correction</dt><dd>{x.correction || '(leave this out)'}</dd>
          </dl>)}
          <dl><dt>Correct sentence</dt><dd className="full">{corrected(shown)}</dd></dl>
        </div>}
      </div>
      {!checking && groups.length === 0 && <p className="working">No mistakes were highlighted.</p>}
      {note && <p className="working">{note}</p>}
    </>
  );
}
