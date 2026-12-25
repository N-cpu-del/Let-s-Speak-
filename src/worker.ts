import { env, pipeline } from '@huggingface/transformers';
let asr: any;
let failed = '';
const files: Record<string, { loaded: number; total: number }> = {};

// Remember which download failed, so the error message can name it.
const realFetch = self.fetch.bind(self);
const trackedFetch = async (...args: Parameters<typeof fetch>) => {
  try {
    return await realFetch(args[0], { ...args[1], referrerPolicy: 'no-referrer' });
  } catch (e) {
    failed = args[0] instanceof Request ? args[0].url : String(args[0]);
    throw e;
  }
};
self.fetch = trackedFetch;
(env as any).fetch = trackedFetch;

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') {
      asr = await pipeline('automatic-speech-recognition', data.model, {
        device: data.device,
        dtype: data.device === 'webgpu' ? { encoder_model: 'fp32', decoder_model_merged: 'q4' } : 'q8',
        progress_callback: (p: any) => {
          if (p.status !== 'progress' || !p.total) return;
          files[p.file] = p;
          const sum = (k: 'loaded' | 'total') => Object.values(files).reduce((n, f) => n + f[k], 0);
          self.postMessage({ type: 'download', loaded: sum('loaded'), total: sum('total') });
        },
      });
      self.postMessage({ type: 'ready' });
    } else {
      const out = await asr(data.audio);
      self.postMessage({ type: 'text', text: out.text.trim() });
    }
  } catch (e) {
    const message = String((e as Error).message ?? e);
    self.postMessage({ type: 'error', message: failed ? `${message} (${failed})` : message });
  }
};
