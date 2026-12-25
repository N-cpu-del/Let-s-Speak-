import { useCallback, useEffect, useRef, useState } from 'react';

export const MAX_MS = 30 * 60 * 1000;
export type Status = 'idle' | 'starting' | 'recording' | 'paused' | 'done';

export function useRecorder() {
  const [status, setStatus] = useState<Status>('idle');
  const [ms, setMs] = useState(0);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const banked = useRef(0);   // time before the latest resume
  const since = useRef(0);    // 0 while paused or stopped
  const session = useRef(0);  // changes on clear, so late events are ignored

  const elapsed = () => banked.current + (since.current ? performance.now() - since.current : 0);
  const freeze = () => { banked.current = Math.min(elapsed(), MAX_MS); since.current = 0; setMs(banked.current); };
  const release = () => rec.current?.stream.getTracks().forEach(t => t.stop());

  const stop = useCallback(() => {
    const r = rec.current;
    if (!r || r.state === 'inactive') return;
    freeze(); r.stop(); release();
  }, []);

  const start = async () => {
    setError(''); setStatus('starting');
    const id = ++session.current;
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
        throw new Error('unsupported');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (id !== session.current) { stream.getTracks().forEach(t => t.stop()); return; }
      const r = new MediaRecorder(stream, { audioBitsPerSecond: 64000 });
      chunks.current = []; banked.current = 0;
      r.ondataavailable = e => { if (id === session.current && e.data.size) chunks.current.push(e.data); };
      r.onstop = () => {
        if (id !== session.current) return;
        freeze(); release();
        if (!chunks.current.length) { setError('No audio was captured. Please record again.'); setStatus('idle'); return; }
        setUrl(URL.createObjectURL(new Blob(chunks.current, { type: r.mimeType })));
        chunks.current = []; setStatus('done');
      };
      rec.current = r;
      r.start(1000);
      since.current = performance.now(); setMs(0); setStatus('recording');
    } catch (e) {
      if (id !== session.current) return;
      release(); setStatus('idle');
      const name = (e as Error).name;
      setError(name === 'NotAllowedError' ? 'Microphone access is blocked. Allow the microphone in your browser settings, then try again.'
        : name === 'NotFoundError' ? 'No microphone was found on this device.'
        : 'This browser could not start recording. Open the link directly in Chrome, Safari or Edge.');
    }
  };

  const pause = () => { if (rec.current?.state === 'recording') { rec.current.pause(); freeze(); setStatus('paused'); } };
  const resume = () => { if (rec.current?.state === 'paused') { rec.current.resume(); since.current = performance.now(); setStatus('recording'); } };

  const clear = () => {
    session.current++;
    if (rec.current && rec.current.state !== 'inactive') rec.current.stop();
    release(); rec.current = null; chunks.current = []; banked.current = 0; since.current = 0;
    if (url) URL.revokeObjectURL(url);
    setUrl(''); setMs(0); setError(''); setStatus('idle');
  };

  useEffect(() => {
    if (status !== 'recording') return;
    const t = setInterval(() => { const n = elapsed(); if (n >= MAX_MS) stop(); else setMs(n); }, 250);
    return () => clearInterval(t);
  }, [status, stop]);

  const active = status === 'recording' || status === 'paused';
  useEffect(() => {
    if (!active && status !== 'done') return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    addEventListener('beforeunload', warn);
    // Keep the screen awake: a locked phone can cut off the microphone.
    let lock: WakeLockSentinel | undefined, gone = false;
    const wake = () => { if (active && document.visibilityState === 'visible')
      navigator.wakeLock?.request('screen').then(l => { if (gone) l.release(); else lock = l; }).catch(() => {}); };
    wake(); document.addEventListener('visibilitychange', wake);
    return () => { gone = true; lock?.release(); removeEventListener('beforeunload', warn); document.removeEventListener('visibilitychange', wake); };
  }, [active, status]);

  return { status, ms, url, error, start, pause, resume, stop, clear };
}
