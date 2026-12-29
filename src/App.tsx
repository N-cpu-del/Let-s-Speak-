import { useEffect, useRef, useState } from 'react';
import { MAX_MS, useRecorder } from './useRecorder';
import Transcriber from './Transcriber';

const clock = (ms: number) => { const s = Math.floor(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const STEPS = ['Record', 'Analyse speaking', 'Understand feedback', 'Clear recording'];

export default function App() {
  const r = useRecorder();
  const dialog = useRef<HTMLDialogElement>(null);
  const [analysed, setAnalysed] = useState(false);
  useEffect(() => setAnalysed(false), [r.url]);
  const active = r.status === 'recording' || r.status === 'paused';
  const step = r.status !== 'done' ? 0 : analysed ? 2 : 1;
  const fixDuration = (a: HTMLAudioElement) => {
    if (a.duration !== Infinity) return;
    a.addEventListener('timeupdate', () => { a.currentTime = 0; }, { once: true });
    a.currentTime = 1e7;
  };

  return (
    <>
      <header>
        <h1>Let’s Speak</h1>
        <p>Record your speaking, then check your feedback.</p>
        <ol className="steps">
          {STEPS.map((s, i) => <li key={s} className={i < step ? 'past' : i === step ? 'now' : ''} aria-current={i === step ? 'step' : undefined}><b>{i + 1}</b>{s}</li>)}
        </ol>
      </header>
      <main>
        <section className={`card recorder ${r.status}`}>
          <p className="state" role="status">{{ idle: 'Ready when you are', starting: 'Waiting for the microphone', recording: 'Recording', paused: 'Paused', done: 'Recording complete' }[r.status]}</p>
          <p className="timer" role="timer">{clock(r.ms)}</p>
          {active && <progress max={MAX_MS} value={r.ms} aria-label="Time used out of 30 minutes" />}
          {active && MAX_MS - r.ms <= 5 * 60000 && <p className="warning" role="alert">Less than 5 minutes left.</p>}
          {r.error && <p className="warning" role="alert">{r.error}</p>}
          <div className="controls">
            {(r.status === 'idle' || r.status === 'starting') && <button className="primary" onClick={r.start} disabled={r.status === 'starting'}>Start recording</button>}
            {r.status === 'recording' && <button onClick={r.pause}>Pause</button>}
            {r.status === 'paused' && <button onClick={r.resume}>Resume</button>}
            {active && <button className="primary" onClick={r.stop}>Stop</button>}
          </div>
          {r.status === 'done' && <audio controls src={r.url} onLoadedMetadata={e => fixDuration(e.currentTarget)} />}
        </section>

        {r.status === 'done' && <Transcriber key={r.url} source={r.url} onReady={() => setAnalysed(true)} />}
        {(active || r.status === 'done') && <button className="clear" onClick={() => dialog.current?.showModal()}>DONE! CLEAR RECORDING</button>}
        <footer>By Nour Elsayed</footer>
      </main>
      <dialog ref={dialog} onClose={e => { if (e.currentTarget.returnValue === 'yes') r.clear(); e.currentTarget.returnValue = ''; }}>
        <form method="dialog">
          <p>Delete your recording and feedback? This cannot be undone.</p>
          <div className="controls"><button value="no">Keep</button><button className="primary" value="yes">Delete</button></div>
        </form>
      </dialog>
    </>
  );
}
