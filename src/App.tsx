import { useRef, useState } from 'react';
import { MAX_MS, useRecorder } from './useRecorder';
import Transcriber from './Transcriber';

const clock = (ms: number) => { const s = Math.floor(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

export default function App() {
  const r = useRecorder();
  const dialog = useRef<HTMLDialogElement>(null);
  const [asked, setAsked] = useState<'discard' | 'done'>('done');
  const [file, setFile] = useState<File | null>(null);
  const [session, setSession] = useState(0);
  const active = r.status === 'recording' || r.status === 'paused';
  const ask = (k: 'discard' | 'done') => { setAsked(k); dialog.current?.showModal(); };
  // Some browsers report an unknown length for fresh recordings; seeking far ahead fixes the progress bar.
  const fixDuration = (a: HTMLAudioElement) => {
    if (a.duration !== Infinity) return;
    a.addEventListener('timeupdate', () => { a.currentTime = 0; }, { once: true });
    a.currentTime = 1e7;
  };

  return (
    <>
      <header><h1>Speaking practice</h1><p>Record your speaking, then listen back. Up to 30 minutes.</p></header>
      <main>
        <section className={`recorder ${r.status}`}>
          <p className="state" role="status">
            {{ idle: 'Ready to record', starting: 'Waiting for the microphone', recording: 'Recording', paused: 'Paused', done: 'Recording finished' }[r.status]}
          </p>
          <p className="timer" role="timer">{clock(r.ms)}</p>
          <progress max={MAX_MS} value={r.ms} aria-label="Time used out of 30 minutes" />
          {active && MAX_MS - r.ms <= 5 * 60000 && <p className="warning" role="alert">Less than 5 minutes left. Recording stops at 30:00.</p>}
          {r.error && <p className="warning" role="alert">{r.error}</p>}
          <div className="controls">
            {(r.status === 'idle' || r.status === 'starting') && <button className="primary" onClick={r.start} disabled={r.status === 'starting'}>Start recording</button>}
            {r.status === 'recording' && <button onClick={r.pause}>Pause</button>}
            {r.status === 'paused' && <button onClick={r.resume}>Resume</button>}
            {active && <button className="primary" onClick={r.stop}>Stop</button>}
            {(active || r.status === 'done') && <button onClick={() => ask('discard')}>Discard and start again</button>}
          </div>
          {r.status === 'done' && <audio controls src={r.url} onLoadedMetadata={e => fixDuration(e.currentTarget)} />}
        </section>

        {r.status === 'idle' && <label className="model">Test with an audio file (temporary, for testing)
          <input key={session} type="file" accept="audio/*,.ogg,.opus" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>}
        <Transcriber key={`${session} ${r.url} ${file?.name} ${file?.lastModified}`} source={r.status === 'done' ? r.url : r.status === 'idle' ? file : null} />

        {(r.status !== 'idle' || file) && <button className="done-button" onClick={() => ask('done')}>DONE! CLEAR RECORDING</button>}
        <p className="note">Your audio stays on this device. The transcript text is sent to Cloudflare to check meaning across the whole speech, so avoid personal details. The downloaded speech model is kept for next time.</p>
      </main>

      <dialog ref={dialog} onClose={e => { if (e.currentTarget.returnValue === 'yes') { r.clear(); setFile(null); setSession(n => n + 1); } e.currentTarget.returnValue = ''; }}>
        <form method="dialog">
          <p>{asked === 'done' ? 'Delete your recording and clear this page?' : 'Delete this recording and start again?'} This cannot be undone.</p>
          <div className="controls"><button value="no">Keep recording</button><button className="primary" value="yes">Delete</button></div>
        </form>
      </dialog>
    </>
  );
}
