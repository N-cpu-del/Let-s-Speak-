import { AutoModelForSeq2SeqLM, AutoTokenizer, env } from '@huggingface/transformers';

// Hugging Face refuses requests that name a workers.dev page as the referrer.
const realFetch = self.fetch.bind(self);
const quietFetch = (url: any, init?: any) => realFetch(url, { ...init, referrerPolicy: 'no-referrer' });
self.fetch = quietFetch;
(env as any).fetch = quietFetch;

const ID = 'vikasghodke/quietchip-grammar-coedit-small-onnx';

self.onmessage = async ({ data }) => {
  try {
    const tokenizer: any = await AutoTokenizer.from_pretrained(ID);
    const model: any = await AutoModelForSeq2SeqLM.from_pretrained(ID, {
      dtype: 'q8', device: 'wasm',
      progress_callback: (p: any) => { if (p.status === 'progress' && p.total) self.postMessage({ type: 'status', text: `Downloading grammar model file: ${Math.round(p.progress)}%` }); },
    });
    for (let i = 0; i < data.length; i++) {
      self.postMessage({ type: 'status', text: `Checking sentence ${i + 1} of ${data.length}` });
      const input = tokenizer(`Fix grammatical errors in this sentence: ${data[i].trim()}`);
      const output = await model.generate({ ...input, max_new_tokens: 200 });
      self.postMessage({ type: 'fixed', index: i, text: tokenizer.batch_decode(output, { skip_special_tokens: true })[0] });
    }
    self.postMessage({ type: 'done' });
  } catch (e) {
    self.postMessage({ type: 'error', text: String((e as Error).message ?? e) });
  }
};
