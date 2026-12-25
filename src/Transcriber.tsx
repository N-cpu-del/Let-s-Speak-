import { useEffect, useRef, useState } from 'react';
import { RATE, decode, isSilent, split } from './audio';

const MODELS = {
  'onnx-community/whisper-tiny.en': 'Faster (tiny)',
  'onnx-community/whisper-base.en': 'More accurate (base)',
};
const mb = (n: number) => `${Math.round(n / 1e6)} MB`;

export default function Transcriber({ source }: { source: Blob | string | null }) {
  const [model, setModel] = useState(Object.keys(MODELS)[0]);
  const [status, setStatus] = useState('');
  const [progress, setProgress] = useState<number>();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const worker = useRef<Worker>();
  const run = useRef(0);
  const stop = () => { run.current++; worker.current?.terminate(); worker.current = undefined; };
  useEffect(() => stop, []);

  const transcribe = async () => {
    stop();
    const id = run.current, started = Date.now();
    const alive = () => id === run.current;
    setBusy(true); setText(''); setProgress(undefined); setStatus('Reading the audio');
    let audio: Float32Array;
    try {
      audio = await decode(typeof source === 'string' ? await (await fetch(source)).blob() : source!);
    } catch {
      if (alive()) { setStatus('This browser cannot read that audio. Try another file or record here.'); setBusy(false); }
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
          else if (data.type === 'download') { setStatus(`Downloading model: ${mb(data.loaded)} of ${mb(data.total)}`); setProgress(data.loaded / data.total); }
          else if (data.type === until) ok(data);
        };
        w.postMessage(msg);
      });
      setStatus('Loading the speech model. The first time needs a download.');
      await ask({ type: 'load', model, device }, 'ready');
      while (done.length < parts.length) {
        setStatus(`Transcribing part ${done.length + 1} of ${parts.length}`); setProgress(done.length / parts.length);
        const piece = audio.slice(...parts[done.length]);
        done.push(isSilent(piece) ? '' : (await ask({ type: 'chunk', audio: piece }, 'text')).text);
        setText(done.filter(Boolean).join(' '));
      }
      return device;
    };

    try {
      const gpu = await (navigator as any).gpu?.requestAdapter().catch(() => null);
      // If the graphics processor fails, carry on from the same part without it.
      const used = gpu ? await attempt('webgpu').catch(() => alive() ? attempt('wasm') : 'wasm') : await attempt('wasm');
      if (!alive()) return;
      const secs = Math.round((Date.now() - started) / 1000);
      setStatus(`Done: ${Math.round(audio.length / RATE)} s of audio in ${secs} s (${used}).${done.some(Boolean) ? '' : ' No speech was heard.'}`);
      setProgress(1);
    } catch (e) {
      if (alive()) setStatus(`Transcription failed: ${(e as Error).message}`);
    }
    if (alive()) { worker.current?.terminate(); setBusy(false); }
  };

  return (
    <>
      <label className="model">Speech model
        <select value={model} disabled={busy} onChange={e => setModel(e.target.value)}>
          {Object.entries(MODELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <button className="analyse" disabled={!source || busy} onClick={transcribe}>Analyse my speaking</button>
      <p className="note">The first use downloads a speech model; its size appears as it loads. Wi-Fi is recommended.</p>
      <section className="results">
        <h2>Transcript</h2>
        <p role="status">{status || 'Record your speaking, then select Analyse my speaking.'}</p>
        {busy && <progress value={progress} />}
        {text && <><p className="transcript">{text}</p>
          <p className="note">Automatic transcripts can miss words or change mistakes. Listen back to check.</p>
          <button onClick={() => navigator.clipboard.writeText(text)}>Copy transcript</button></>}
      </section>
    </>
  );
}
