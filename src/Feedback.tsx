import { useEffect, useState } from 'react';
import { Issue, apply, compare, pastTense, sentences } from './grammar';
import { vocabulary } from './vocab';
import { locate } from './context';
import './feedback.css';

export default function Feedback({ text }: { text: string }) {
  const [status, setStatus] = useState('Loading the grammar model');
  const [issues, setIssues] = useState<Issue[]>([]);
  const [fixes, setFixes] = useState<string[]>([]);
  const [open, setOpen] = useState<Issue[]>([]);
  const [done, setDone] = useState(false);
  const [context, setContext] = useState<Issue[]>([]);
  const [contextStatus, setContextStatus] = useState('');

  // Separate check of the whole transcript. If it fails, the other highlights still work.
  useEffect(() => {
    const stop = new AbortController();
    setContext([]); setContextStatus('Checking meaning across the whole speech');
    fetch('/api/context', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, model: 'small' }), signal: stop.signal })
      .then(r => r.json())
      .then(data => { if (data.error) throw new Error(data.error); setContext(locate(text, data.answer)); setContextStatus(''); })
      .catch(() => { if (!stop.signal.aborted) setContextStatus('The whole-speech check is not available. Grammar and vocabulary highlights still work.'); });
    return () => stop.abort();
  }, [text]);

  useEffect(() => {
    setIssues([]); setFixes([]); setOpen([]); setDone(false);
    const list = sentences(text);
    const worker = new Worker(new URL('./grammarWorker.ts', import.meta.url), { type: 'module' });
    worker.onerror = () => setStatus('Grammar check stopped. This device may not have enough memory.');
    worker.onmessage = ({ data }) => {
      if (data.type === 'status') setStatus(data.text);
      if (data.type === 'error') { setStatus(`Grammar check failed: ${data.text}`); worker.terminate(); }
      if (data.type === 'done') { setStatus(''); setDone(true); worker.terminate(); }
      if (data.type === 'fixed') {
        const offset = list.slice(0, data.index).join('').length;
        const said = list[data.index];
        const rules = pastTense(said);
        const extra = compare(said, data.text).filter(x => !rules.some(r => x.start < r.end && r.start < x.end));
        const found = [...rules, ...vocabulary(said), ...extra].sort((p, q) => p.start - q.start).map(x => ({ ...x, start: x.start + offset, end: x.end + offset }));
        if (found.length) {
          const fixed = [pastTense, vocabulary].reduce((t, check) => apply(t, check(t).sort((p, q) => p.start - q.start)), data.text);
          setIssues(old => [...old, ...found]); setFixes(old => [...old, fixed]);
        }
      }
    };
    worker.postMessage(list);
    return () => worker.terminate();
  }, [text]);

  // Issues that overlap share one highlight, and tapping it shows all of them.
  const groups: { start: number; end: number; list: Issue[] }[] = [];
  const all = [...issues, ...context.filter(c => !issues.some(x => c.start < x.end && x.start < c.end && x.correction.includes(c.correction)))];
  for (const x of [...all].sort((p, q) => p.start - q.start)) {
    const g = groups[groups.length - 1];
    if (g && x.start < g.end) { g.list.push(x); g.end = Math.max(g.end, x.end); }
    else groups.push({ start: x.start, end: x.end, list: [x] });
  }
  let at = 0;
  const marked = groups.flatMap((g, i) => {
    const kind = g.list.every(x => x.vocab) ? 'grammar vocab' : 'grammar';
    const part = [text.slice(at, g.start), <button key={i} className={kind} onClick={() => setOpen(g.list)}>{text.slice(g.start, g.end)}</button>];
    at = g.end;
    return part;
  });
  const counts = all.reduce<Record<string, number>>((c, x) => ({ ...c, [x.type]: (c[x.type] ?? 0) + 1 }), {});

  return (
    <>
      <p className="note"><span className="grammar">Yellow</span> grammar. <span className="grammar vocab">Blue</span> vocabulary and natural expression. Tap for help.</p>
      <p className="transcript">{marked}{text.slice(at)}</p>
      {open.length > 0 && <div className="card">
        {open.map((x, i) => <div key={i}>
          <h3>{x.type}</h3>
          <p><b>Original:</b> {x.original}</p>
          <p><b>Correction:</b> {x.correction || '(leave this out)'}</p>
          <p><b>Explanation:</b> {x.why}</p>
          {x.example && <p><b>Example:</b> {x.example}</p>}
        </div>)}
        <button onClick={() => setOpen([])}>Close</button>
      </div>}
      {status && <p role="status">{status}</p>}
      {contextStatus && <p role="status">{contextStatus}</p>}
      {done && <>
        <h2>Grammar and vocabulary report</h2>
        {all.length === 0 ? <p>Nothing was highlighted. This does not mean everything is correct: the checker misses some mistakes.</p> : <>
          <p>Areas to revise:</p>
          <ul>{Object.entries(counts).map(([k, v]) => <li key={k}>{k}: {v}</li>)}</ul>
          <p>Suggested sentences to practise aloud:</p>
          <ul>{fixes.map((f, i) => <li key={i}>{f}</li>)}</ul>
        </>}
      </>}
    </>
  );
}
