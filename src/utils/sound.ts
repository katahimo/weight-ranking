// Classroom-friendly Web Audio API sound effects (no external audio assets needed)

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioContextCtor =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextCtor) return null;
  if (!audioCtx) {
    audioCtx = new AudioContextCtor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startTime: number,
  duration: number,
  volume = 0.14,
  type: OscillatorType = 'triangle'
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startTime);

  gain.gain.setValueAtTime(0.001, startTime);
  gain.gain.exponentialRampToValueAtTime(volume, startTime + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startTime);
  osc.stop(startTime + duration + 0.02);
}

export function playRevealSound(enabled: boolean) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  playTone(ctx, 523.25, now, 0.22, 0.12, 'triangle'); // C5
  playTone(ctx, 659.25, now + 0.07, 0.26, 0.12, 'triangle'); // E5
}

export function playHeavierSound(enabled: boolean) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
  notes.forEach((n, idx) => {
    playTone(ctx, n, now + idx * 0.075, 0.3, 0.13, 'triangle');
  });
}

export function playNewRecordFanfare(enabled: boolean) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  // Joyful classroom trumpet/bell fanfare: C5 - E5 - G5 - C6 (chord)
  playTone(ctx, 523.25, now, 0.14, 0.14, 'triangle');
  playTone(ctx, 659.25, now + 0.11, 0.14, 0.14, 'triangle');
  playTone(ctx, 783.99, now + 0.22, 0.16, 0.15, 'triangle');
  playTone(ctx, 1046.5, now + 0.34, 0.65, 0.17, 'triangle');
  playTone(ctx, 783.99, now + 0.34, 0.65, 0.09, 'sine');
  playTone(ctx, 523.25, now + 0.34, 0.65, 0.09, 'sine');
}
