// Spoken replies using the browser's built-in text-to-speech (free, nothing is
// sent to a server). Quality depends on the Arabic voices installed on the device.
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

let voices = [];
const loadVoices = () => { voices = window.speechSynthesis.getVoices(); };
if (canSpeak()) { loadVoices(); window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices); }

export const hasArabicVoice = () => voices.some((v) => v.lang?.toLowerCase().startsWith('ar'));

const plain = (t) => String(t || '').replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim();

/** Speak one agent's reply; `index` gives each agent a slightly different pitch/rate so voices are distinguishable. */
export function speak(text, index = 0) {
  if (!canSpeak()) return;
  const u = new SpeechSynthesisUtterance(plain(text).slice(0, 600));
  u.lang = 'ar-SA';
  const ar = voices.filter((v) => v.lang?.toLowerCase().startsWith('ar'));
  if (ar.length) u.voice = ar[index % ar.length];
  u.pitch = 0.8 + (index % 5) * 0.12;
  u.rate = 0.95 + (index % 3) * 0.05;
  window.speechSynthesis.speak(u);
}

export const stopSpeaking = () => { if (canSpeak()) window.speechSynthesis.cancel(); };
