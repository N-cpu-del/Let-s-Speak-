export const RATE = 16000;

// Cut long audio at the quietest moment between 20 s and 29 s, so pieces never overlap
// and each fits Whisper's 30 s window.
export function split(a: Float32Array): [number, number][] {
  const parts: [number, number][] = [];
  const win = RATE / 5, hop = RATE / 20;
  let from = 0;
  while (a.length - from > 29 * RATE) {
    let best = from + 29 * RATE, low = Infinity;
    for (let i = from + 20 * RATE; i + win <= from + 29 * RATE; i += hop) {
      let sum = 0;
      for (let j = i; j < i + win; j++) sum += a[j] * a[j];
      if (sum < low) { low = sum; best = i + win / 2; }
    }
    parts.push([from, best]); from = best;
  }
  parts.push([from, a.length]);
  return parts;
}

// Whisper can invent words for silence, so pieces with no audible sound are skipped.
export function isSilent(a: Float32Array) {
  for (let i = 0; i < a.length; i += RATE / 10) {
    const f = a.subarray(i, i + RATE / 10);
    let sum = 0;
    for (const x of f) sum += x * x;
    if (Math.sqrt(sum / f.length) > 0.008) return false;
  }
  return true;
}

export async function decode(blob: Blob) {
  const ctx = new OfflineAudioContext(1, 1, RATE);
  const b = await ctx.decodeAudioData(await blob.arrayBuffer());
  const out = b.getChannelData(0).slice();
  for (let c = 1; c < b.numberOfChannels; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < out.length; i++) out[i] += (d[i] - out[i]) / (c + 1);
  }
  return out;
}

// A 16-bit WAV file of one piece, for online transcription.
export function wav(a: Float32Array) {
  const v = new DataView(new ArrayBuffer(44 + a.length * 2));
  const tag = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  tag(0, 'RIFF'); v.setUint32(4, 36 + a.length * 2, true); tag(8, 'WAVE'); tag(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  tag(36, 'data'); v.setUint32(40, a.length * 2, true);
  a.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
  return new Blob([v.buffer], { type: 'audio/wav' });
}
