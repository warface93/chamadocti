import { RequestKind, soundNotes } from './adminNotifications';

let context: AudioContext | undefined;

/** Must be called by an explicit administrator gesture, never on mount. */
export async function unlockNotificationAudio() {
  try {
    context ??= new AudioContext();
    await context.resume();
    return context.state === 'running';
  } catch { return false; }
}

export function playNotificationSound(kind: RequestKind) {
  if (!context || context.state !== 'running') return false;
  try {
    const audio = context;
    soundNotes[kind].forEach((frequency, index) => {
      const start = audio.currentTime + index * 0.18;
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.12, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
      oscillator.connect(gain);
      gain.connect(audio.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.18);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    });
    return true;
  } catch { return false; }
}