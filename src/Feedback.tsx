import { useEffect, useRef, useState } from 'react';
import { Issue, apply, compare, pastTense, sentences } from './grammar';
import { vocabulary } from './vocab';
import { locate } from './context';
import { mask, onlyNoise, tidy } from './clean';
import './feedback.css';

export default function Feedback({ text }: { text: string }) {
  const [issues, setIssues] = useState<Issue[]>([]);
  const [context, setContext] = useState<Issue[]>([]);
  const [checking, setChecking] = useState(true);
  const [meaning, setMeaning] = useState(true);
  const [note, setNote] = useState('');
  const [contextNote, setContextNote] = useState('');
  const [open, setOpen] = useState<{ i: number; top: number; left: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setIssues([]); setOpen(null); setChecking(true); setNote('');
    const list = sentences(text);
    const worker = new Worker(new URL('./grammarWorker.ts', import.meta.url), { type: 'module' });
    const fail = (why: string) => { setNote(`The grammar check could not run on this device. (${why.slice(0, 120)})`); setChecking(false); worker.terminate(); };
    worker.onerror = e => fail(e.message || 'possibly not enough memory');
    worker.onmessage = ({ data }) => {
      if (data.type === 'error') fail(data.text);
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
  }, [text]);

  useEffect(() => {
    const stop = new AbortController();
    setContext([]); setMeaning(true); setContextNote('');
    const check = () => fetch('/api/context', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, model: 'small' }), signal: stop.signal })
      .then(r => r.json())
      .then(data => { if (data.error) throw new Error(data.error); return locate(text, data.answer); });
    check().catch(check) // one retry for a passing fault
      .then(found => { setContext(found); setMeaning(false); })
      .catch(e => { if (!stop.signal.aborted) { setContextNote(`The whole-speech check (he/she, them, references) could not run. (${String(e.message).slice(0, 120)})`); setMeaning(false); } });
    return () => stop.abort();
  }, [text]);

  // Overlapping mistakes share one highlight.
  const groups: { start: number; end: number; list: Issue[] }[] = [];
  const all = [...issues, ...context].filter(x => !onlyNoise(x.original, x.correction)).sort((a, b) => a.start - b.start);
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
      {(checking || meaning) && <p className="working" role="status">Checking your English…</p>}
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
      {!checking && !meaning && groups.length === 0 && <p className="working">No mistakes were highlighted.</p>}
      {[note, contextNote].map(n => n && <p key={n} className="working">{n}</p>)}
    </>
  );
}
