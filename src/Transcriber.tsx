import { useEffect, useRef, useState } from 'react';
import { RATE, decode, isSilent, split, wav } from './audio';
import Feedback from './Feedback';

export default function Transcriber({ source, onReady }: { source: string; onReady: () => void }) {
  const model = 'onnx-community/whisper-tiny.en';
  const [status, setStatus] = useState('');
  const [progress, setProgress] = useState<number>();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const worker = useRef<Worker>();
  const run = useRef(0);
  const [backup, setBackup] = useState(false);
  const stop = () => { run.current++; worker.current?.terminate(); worker.current = undefined; };
  useEffect(() => stop, []);

  const transcribe = async () => {
    stop();
    const id = run.current, started = Date.now();
    const alive = () => id === run.current;
    setBusy(true); setBackup(false); setText(''); setProgress(undefined); setStatus('Reading the audio');
    let audio: Float32Array;
    try {
      audio = await decode(await (await fetch(source)).blob());
    } catch {
      if (alive()) { setStatus('This browser cannot read that audio. Please record again.'); setBusy(false); }
      return;
    }
    if (!alive()) return;
    const parts = split(audio);
    const done: string[] = [];

    const attempt = async (device: 'webgpu' | 'wasm') => {
      worker.current?.terminate();
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      worker.current = w;
      const ask = (msg: object, until: string) => new Promise<any>((ok, fail) => {
        w.onerror = e => fail(new Error(e.message || 'The speech model stopped. This device may not have enough memory.'));
        w.onmessage = ({ data }) => {
          if (!alive()) return;
          if (data.type === 'error') fail(new Error(data.message));
          else if (data.type === 'download') { setStatus(`Getting ready: ${Math.round(100 * data.loaded / data.total)}%`); setProgress(data.loaded / data.total); }
          else if (data.type === until) ok(data);
        };
        w.postMessage(msg);
      });
      setStatus('Getting ready');
      await ask({ type: 'load', model, device }, 'ready');
      while (done.length < parts.length) {
        setStatus(`Writing your words: part ${done.length + 1} of ${parts.length}`); setProgress(done.length / parts.length);
        const piece = audio.slice(...parts[done.length]);
        done.push(isSilent(piece) ? '' : (await ask({ type: 'chunk', audio: piece }, 'text')).text);
        setText(done.filter(Boolean).join(' '));
      }
      return device;
    };

    try {
      const online = async (piece: Float32Array): Promise<string> => {
        const res = await fetch('/api/transcribe', { method: 'POST', body: wav(piece), signal: AbortSignal.timeout(60000) });
        const data = await res.json();
        if (data.error) throw new Error(data.error);
        return data.text.trim();
      };
      // Online first: it is more accurate and the same on every device.
      try {
        while (done.length < parts.length && alive()) {
          setStatus(`Writing your words: part ${done.length + 1} of ${parts.length}`); setProgress(done.length / parts.length);
          const piece = audio.slice(...parts[done.length]);
          done.push(isSilent(piece) ? '' : await online(piece).catch(() => online(piece)));
          if (alive()) setText(done.filter(Boolean).join(' '));
        }
      } catch {
        if (alive()) setBackup(true); // the rest is written on this device
      }
      const used = alive() && done.length < parts.length ? await attempt('wasm') : 'online';
      if (!alive()) return;
      void used; void started;
      setStatus(done.some(Boolean) ? '' : 'No speech was heard. Please record again.');
      if (done.some(Boolean)) onReady();
      setProgress(1);
    } catch (e) {
      if (alive()) setStatus(`Transcription failed: ${(e as Error).message}`);
    }
    if (alive()) { worker.current?.terminate(); setBusy(false); }
  };

  return (
    <>
      {!busy && !text && <button className="primary analyse" onClick={transcribe}>Analyse my speaking</button>}
      {(busy || text || status) && <section className="card">
        <h2>Your transcript</h2>
        {status && <p className="working" role="status">{status}</p>}
        {busy && <progress value={progress} />}
        {backup && <p className="working">Online writing is unavailable, so this device is writing your words. It may be less accurate.</p>}
        {text && (busy ? <p className="transcript">{text}</p> : <Feedback text={text} />)}
      </section>}
    </>
  );
}
