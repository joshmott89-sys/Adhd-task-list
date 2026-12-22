// Sound: the drum when something is finished, and turning recordings into a format every AI accepts.
let sharedCtx = null;
export function getAudioCtx() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedCtx) sharedCtx = new AudioCtx();
  if (sharedCtx.state === 'suspended') sharedCtx.resume().catch(() => {});
  return sharedCtx;
}

export function playDrum() {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Deep Percussive Taiko Drum "DON!!" Thump
    const drumOsc = ctx.createOscillator();
    const drumGain = ctx.createGain();
    drumOsc.type = 'triangle';
    drumOsc.frequency.setValueAtTime(155, now);
    drumOsc.frequency.exponentialRampToValueAtTime(46, now + 0.16);

    drumGain.gain.setValueAtTime(0.001, now);
    drumGain.gain.linearRampToValueAtTime(0.28, now + 0.012);
    drumGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

    drumOsc.connect(drumGain);
    drumGain.connect(ctx.destination);
    drumOsc.start(now);
    drumOsc.stop(now + 0.34);

    // 2. Crisp Brass/Chime Accent
    [587.33, 880].forEach((freq, i) => {
      const chimeOsc = ctx.createOscillator();
      const chimeGain = ctx.createGain();
      chimeOsc.type = 'sine';
      chimeOsc.frequency.setValueAtTime(freq, now + 0.04 + i * 0.05);
      chimeGain.gain.setValueAtTime(0.001, now + 0.04 + i * 0.05);
      chimeGain.gain.exponentialRampToValueAtTime(0.055, now + 0.06 + i * 0.05);
      chimeGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34 + i * 0.05);

      chimeOsc.connect(chimeGain);
      chimeGain.connect(ctx.destination);
      chimeOsc.start(now + 0.04 + i * 0.05);
      chimeOsc.stop(now + 0.36 + i * 0.05);
    });
  } catch (e) {}
}

// Convert whatever the phone recorded (mp4 on iPhone, webm on Android) to small 16 kHz mono WAV,
// which every provider accepts. Resolves to null if the browser cannot convert it.
export async function toSpeechWav(blob) {
  try {
    const ctx = getAudioCtx();
    const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!ctx || !OfflineCtx) return null;
    const encoded = await blob.arrayBuffer();
    const decoded = await new Promise((resolve, reject) => ctx.decodeAudioData(encoded, resolve, reject));
    const RATE = 16000;
    const offline = new OfflineCtx(1, Math.max(1, Math.ceil(decoded.duration * RATE)), RATE);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start();
    const rendered = await offline.startRendering();
    const samples = rendered.getChannelData(0);
    const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
    const writeText = (at, s) => { for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i)); };
    writeText(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); writeText(8, 'WAVE');
    writeText(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, RATE, true); view.setUint32(28, RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    writeText(36, 'data'); view.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    }
    return new Blob([view], { type: 'audio/wav' });
  } catch (err) {
    return null;
  }
}
