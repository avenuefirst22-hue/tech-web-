// Helpers for attachments (images, PDFs, voice notes) kept in the browser.
// Nothing is stored on a server: files live in memory for the session and are
// sent to the agent endpoint only for stages that need them.
import { authHeaders } from './supabase.js';
import { extractText } from './office.js';

export const LIMITS = {
  sendableBytes: 3 * 1024 * 1024, // images + PDFs sent to the model, total per request
  audioBytes: 3 * 1024 * 1024,    // one voice note sent for transcription
};

const IMAGE = /^image\/(png|jpe?g|webp|gif)$/i;

export const kindOf = (mime = '', name = '') =>
  IMAGE.test(mime) ? 'image'
  : mime === 'application/pdf' || /\.pdf$/i.test(name) ? 'pdf'
  : mime.startsWith('audio/') ? 'audio'
  : 'other';

export const fmtSize = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

const toDataUrl = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

let seq = 0;

/** Turn a File/Blob into an attachment object the UI and engine understand. */
export async function makeAttachment(file, { name, voice = false, seconds = 0 } = {}) {
  const mime = file.type || '';
  const nm = name || file.name || 'file';
  const kind = voice ? 'audio' : kindOf(mime, nm);
  // Word / Excel / CAD / text files: read their content so the agents can use it.
  const ex = kind === 'other' && !voice ? await extractText(Object.assign(file, file.name ? {} : { name: nm })) : { text: '', note: '' };
  return {
    extracted: ex.text, extractNote: ex.note, extractWarn: !!ex.warn,
    id: `att-${Date.now()}-${++seq}`,
    name: nm, mime, size: file.size, kind, voice, seconds,
    url: URL.createObjectURL(file),     // for preview / playback / download
    dataUrl: kind === 'other' ? null : await toDataUrl(file), // what gets sent to the model
    transcript: '',
  };
}

/** Total bytes of the files that would be sent to the model (images + PDFs). */
export const sendableSize = (atts) => atts.filter((a) => a.kind === 'image' || a.kind === 'pdf').reduce((s, a) => s + a.size, 0);

/** Voice note -> Arabic text via the server (needs a live OpenAI key). */
export async function transcribe(att) {
  if (att.size > LIMITS.audioBytes) throw new Error('المقطع الصوتي أكبر من 3 ميجابايت.');
  const res = await fetch('/api/agent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify({ op: 'transcribe', audio: att.dataUrl, filename: att.name }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data.text || '';
}
