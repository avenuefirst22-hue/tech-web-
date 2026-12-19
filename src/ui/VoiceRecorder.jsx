import React, { useEffect, useRef, useState } from 'react';
import '../media.css';
import { makeAttachment } from '../lib/media.js';

const MAX_SECONDS = 120;

/** Record a voice note with the microphone. Calls onRecorded(attachment) when stopped. */
export default function VoiceRecorder({ onRecorded, label = '🎙 تسجيل ملاحظة صوتية', compact = false }) {
  const [state, setState] = useState('idle'); // idle | recording
  const [secs, setSecs] = useState(0);
  const [error, setError] = useState('');
  const rec = useRef(null);
  const chunks = useRef([]);
  const timer = useRef(null);
  const stream = useRef(null);
  const started = useRef(0);

  const cleanup = () => {
    clearInterval(timer.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };
  useEffect(() => cleanup, []);

  const start = async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('المتصفح لا يدعم تسجيل الصوت.');
      return;
    }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError('لم يُسمح باستخدام الميكروفون. فعّل الإذن من إعدادات المتصفح.');
      return;
    }
    chunks.current = [];
    const mr = new MediaRecorder(stream.current);
    rec.current = mr;
    mr.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
    mr.onstop = async () => {
      const seconds = Math.max(1, Math.round((Date.now() - started.current) / 1000));
      const blob = new Blob(chunks.current, { type: mr.mimeType || 'audio/webm' });
      cleanup();
      setState('idle'); setSecs(0);
      if (blob.size) {
        const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
        const stamp = new Date().toTimeString().slice(0, 5).replace(':', '');
        onRecorded(await makeAttachment(blob, { name: `ملاحظة-صوتية-${stamp}.${ext}`, voice: true, seconds }));
      }
    };
    started.current = Date.now();
    mr.start();
    setState('recording'); setSecs(0);
    timer.current = setInterval(() => {
      const s = Math.round((Date.now() - started.current) / 1000);
      setSecs(s);
      if (s >= MAX_SECONDS) mr.state === 'recording' && mr.stop();
    }, 500);
  };

  const stop = () => rec.current?.state === 'recording' && rec.current.stop();
  const mmss = `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;

  return (
    <div className={`voice ${compact ? 'compact' : ''}`}>
      {state === 'idle'
        ? <button type="button" className="ghost" onClick={start} title="تسجيل ملاحظة صوتية">{compact ? '🎙' : label}</button>
        : <button type="button" className="danger rec" onClick={stop}>⏹ إيقاف <span dir="ltr">{mmss}</span></button>}
      {error && <small className="voice-err">{error}</small>}
    </div>
  );
}
