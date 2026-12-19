import React, { useEffect, useRef, useState } from 'react';
import { engine } from '../engine/index.js';
import { agents } from '../config/agents.js';
import { AgentDot } from './common.jsx';
import VoiceRecorder from './VoiceRecorder.jsx';
import { transcribe } from '../lib/media.js';
import '../media.css';
import { fmtTime } from '../i18n/ar.js';

const byId = Object.fromEntries(agents.map((a) => [a.id, a]));

/** Pick who joins the meeting (one, several or everyone), then talk to them. Only calls engine actions. */
export default function MeetingPanel({ state, preselect, onClose, toast }) {
  const meeting = state.meeting;
  const [picked, setPicked] = useState(preselect ? [preselect] : []);
  const [topic, setTopic] = useState('');
  const [text, setText] = useState('');
  const [voiceBusy, setVoiceBusy] = useState(false);
  const end = useRef(null);
  const live = !state.simulated;
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [meeting?.messages.length]);

  const free = (id) => !state.agents[id].taskId && state.agents[id].status === 'idle';
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const freeIds = agents.filter((a) => free(a.id)).map((a) => a.id);
  const allPicked = freeIds.length > 0 && freeIds.every((id) => picked.includes(id));

  const start = () => {
    const r = engine.startMeeting({ agentIds: picked, topic });
    toast(r.message, r.ok ? 'ok' : 'warn');
  };
  const send = (e) => { e?.preventDefault(); if (!text.trim() || meeting.thinking) return; engine.meetingSay(text); setText(''); };
  const voice = async (att) => {
    if (!live) { toast('تحويل الصوت إلى نص يحتاج الوكلاء الحقيقيين (مفتاح OpenAI).', 'warn'); return; }
    setVoiceBusy(true);
    try { const said = (await transcribe(att)).trim(); setText((t) => `${t} ${said}`.trim()); }
    catch (err) { toast(`تعذر تفريغ الصوت: ${err.message}`, 'warn'); }
    setVoiceBusy(false);
  };

  return (
    <aside className="panel right">
      <header className="card-head">
        <span className="meet-ico" aria-hidden>👥</span>
        <div className="grow"><h2>{meeting ? meeting.topic : 'اجتماع جديد'}</h2><small>قاعة الاجتماعات</small></div>
        <button className="x" onClick={onClose} aria-label="إغلاق">✕</button>
      </header>
      <div className="panel-body">
        {!meeting ? (
          <>
            <label className="field">موضوع الاجتماع
              <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="مثال: تنسيق تعارضات المصاعد" />
            </label>
            <h4>من تريد أن يحضر؟ <small className="muted">({picked.length} من {freeIds.length} متاحين)</small></h4>
            <div className="pick-actions">
              <button type="button" className="mini" onClick={() => setPicked(allPicked ? [] : freeIds)}>{allPicked ? 'إلغاء تحديد الكل' : 'تحديد الكل'}</button>
              {picked.length > 0 && !allPicked && <button type="button" className="mini" onClick={() => setPicked([])}>مسح</button>}
            </div>
            <ul className="pick">
              {agents.map((a) => (
                <li key={a.id}>
                  <label className={!free(a.id) ? 'off' : ''}>
                    <input type="checkbox" checked={picked.includes(a.id)} disabled={!free(a.id)} onChange={() => toggle(a.id)} />
                    <AgentDot agent={a} size={24} />
                    <span>{a.name}</span>
                    {!free(a.id) && <small className="muted">مشغول بمهمة</small>}
                  </label>
                </li>
              ))}
            </ul>
            <button className="primary wide" disabled={!picked.length} onClick={start}>بدء الاجتماع</button>
            <p className="muted small">يمشي المشاركون إلى قاعة الاجتماعات، وتتحدث معهم من هنا بالكتابة أو بالصوت. كل مشارك يرد باستدعاء نموذج مستقل، فكلما زاد العدد زادت التكلفة.</p>
          </>
        ) : (
          <>
            <div className="team">{meeting.agentIds.map((id) => <span key={id} title={byId[id].name}><AgentDot agent={byId[id]} size={26} />{byId[id].short}</span>)}</div>
            <div className="chat">
              <div className="chat-log">
                {!meeting.messages.length && <p className="muted">ابدأ الحديث — سيرد كل مشارك من منظور تخصصه.{!live && ' (الردود محاكاة)'}</p>}
                {meeting.messages.map((m, i) => (
                  <div key={i} className={`msg ${m.role}`}>
                    {m.agentId && <b className="who">{byId[m.agentId].short}</b>}
                    {m.text}<time dir="ltr">{fmtTime(m.ts)}</time>
                  </div>
                ))}
                {meeting.thinking && <p className="muted small">المشاركون يفكرون…</p>}
                <div ref={end} />
              </div>
              <form onSubmit={send}>
                <input value={text} onChange={(e) => setText(e.target.value)} placeholder={voiceBusy ? 'جارٍ تفريغ الصوت…' : 'اكتب للمجتمعين…'} />
                <VoiceRecorder compact onRecorded={voice} />
                <button className="primary" disabled={meeting.thinking || !text.trim()}>إرسال</button>
              </form>
            </div>
            <button className="danger wide" onClick={() => { engine.endMeeting(); toast('انتهى الاجتماع وعاد الوكلاء إلى مكاتبهم.'); }}>إنهاء الاجتماع</button>
          </>
        )}
      </div>
    </aside>
  );
}
