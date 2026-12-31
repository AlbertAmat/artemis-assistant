/** Energy-based end-of-sentence detector (16-bit mono 16 kHz PCM). */
export function createVad({ threshold = 500, silenceMs = 900, startTimeoutMs = 5000, maxMs = 12000 } = {}) {
  let total = 0, silence = 0, voiced = 0;
  return (pcm) => {
    const samples = Math.floor(pcm.length / 2);
    if (!samples) return 'listening';
    let sum = 0;
    for (let i = 0; i < samples; i++) sum += pcm.readInt16LE(i * 2) ** 2;
    const ms = samples / 16;
    total += ms;
    if (Math.sqrt(sum / samples) > threshold) { voiced += ms; silence = 0; }
    else silence += ms;
    if (voiced >= 200 && (silence >= silenceMs || total >= maxMs)) return 'done';
    if (voiced < 200 && total >= startTimeoutMs) return 'nothing';
    return 'listening';
  };
}
