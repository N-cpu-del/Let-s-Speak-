import { useEffect, useState } from 'react';
import { Issue, compare, sentences } from './grammar';
import './feedback.css';

export default function Feedback({ text }: { text: string }) {
  const [status, setStatus] = useState('Loading the grammar model');
  const [issues, setIssues] = useState<Issue[]>([]);
  const [fixes, setFixes] = useState<string[]>([]);
  const [open, setOpen] = useState<Issue | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    setIssues([]); setFixes([]); setOpen(null); setDone(false);
    const list = sentences(text);
    const worker = new Worker(new URL('./grammarWorker.ts', import.meta.url), { type: 'module' });
    worker.onerror = () => setStatus('Grammar check stopped. This device may not have enough memory.');
    worker.onmessage = ({ data }) => {
      if (data.type === 'status') setStatus(data.text);
      if (data.type === 'error') { setStatus(`Grammar check failed: ${data.text}`); worker.terminate(); }
      if (data.type === 'done') { setStatus(''); setDone(true); worker.terminate(); }
      if (data.type === 'fixed') {
        const offset = list.slice(0, data.index).join('').length;
        const found = compare(list[data.index], data.text).map(x => ({ ...x, start: x.start + offset, end: x.end + offset }));
        if (found.length) { setIssues(old => [...old, ...found]); setFixes(old => [...old, data.text]); }
      }
    };
    worker.postMessage(list);
    return () => worker.terminate();
  }, [text]);

  let at = 0;
  const marked = issues.flatMap((x, i) => {
    if (x.start < at) return [];
    const part = [text.slice(at, x.start), <button key={i} className="grammar" onClick={() => setOpen(x)}>{text.slice(x.start, x.end)}</button>];
    at = x.end;
    return part;
  });
  const counts = issues.reduce<Record<string, number>>((c, x) => ({ ...c, [x.type]: (c[x.type] ?? 0) + 1 }), {});

  return (
    <>
      <p className="note"><span className="grammar">Yellow</span> possible grammar mistake. Tap it for help.</p>
      <p className="transcript">{marked}{text.slice(at)}</p>
      {open && <div className="card">
        <h3>{open.type}</h3>
        <p><b>Original:</b> {open.original}</p>
        <p><b>Correction:</b> {open.correction || '(leave this out)'}</p>
        <p><b>Explanation:</b> {open.why}</p>
        {open.example && <p><b>Example:</b> {open.example}</p>}
        <button onClick={() => setOpen(null)}>Close</button>
      </div>}
      {status && <p role="status">{status}</p>}
      {done && <>
        <h2>Grammar report</h2>
        {issues.length === 0 ? <p>The checker found no mistakes. It can miss some, so ask your teacher too.</p> : <>
          <p>Areas to revise:</p>
          <ul>{Object.entries(counts).map(([k, v]) => <li key={k}>{k}: {v}</li>)}</ul>
          <p>Suggested sentences to practise aloud:</p>
          <ul>{fixes.map((f, i) => <li key={i}>{f}</li>)}</ul>
        </>}
      </>}
    </>
  );
}
