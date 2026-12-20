import React, { useState, useRef, useEffect } from 'react';
import { engine } from '../engine/index.js';
import { roomById } from '../engine/layout.js';
import { services } from '../config/services.js';
import { stages } from '../config/workflow.js';
import { AgentDot, StatusPill, Code } from './common.jsx';
import { fmtTime } from '../i18n/ar.js';
import { agents } from '../config/agents.js';
import VoiceRecorder from './VoiceRecorder.jsx';
import { transcribe } from '../lib/media.js';
import { capabilities } from '../agents/capabilities.js';
import { tools } from '../agents/tools.js';
import { knowledgeBases } from '../config/knowledge.js';

const kbById = Object.fromEntries(knowledgeBases.map((k) => [k.id, k]));
const STATUS_AR = { live: 'يعمل', planned: 'مخطَّط (غير مُنفَّذ)', empty: 'فارغة', partial: 'جزئية', ready: 'جاهزة' };

const stageName = Object.fromEntries(stages.map((s) => [s.id, s.name]));

function Chat({ agent, state }) {
  const msgs = state.chats[agent.id] || [];
  const [text, setText] = useState('');
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs.length]);
  const send = (e) => { e.preventDefault(); if (!text.trim()) return; engine.chat(agent.id, text.trim()); setText(''); };
  return (
    <div className="chat">
      <div className="chat-log">
        {!msgs.length && <p className="muted">ابدأ محادثة مع {agent.name}.{state.simulated ? ' (الردود محاكاة)' : ''}</p>}
        {msgs.map((m, i) => <div key={i} className={`msg ${m.role}`}>{m.text}<time dir="ltr">{fmtTime(m.ts)}</time></div>)}
        <div ref={end} />
      </div>
      <form onSubmit={send}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="اكتب رسالة…" />
        <VoiceRecorder compact onRecorded={async (att) => {
          if (state.simulated) { setText((t) => t || 'تحويل الصوت إلى نص يحتاج الوكلاء الحقيقيين'); return; }
          try { const said = (await transcribe(att)).trim(); setText((t) => `${t} ${said}`.trim()); } catch { setText((t) => t || 'تعذر تفريغ الصوت'); }
        }} />
        <button className="primary">إرسال</button>
      </form>
    </div>
  );
}

function Work({ agent, state }) {
  const items = [];
  state.tasks.forEach((tk) => tk.stages.forEach((s) => { if (s.status === 'done' && s.actorIds.includes(agent.id) && s.output) items.push({ tk, s }); }));
  if (!items.length) return <p className="muted">لا توجد أعمال مكتملة لهذا الوكيل بعد.</p>;
  return (
    <div className="list">
      {items.map(({ tk, s }, i) => (
        <details key={i} className="work"><summary><b>{s.name}</b> <small><Code>{tk.id}</Code></small></summary><p>{s.summary}</p><pre>{s.output}</pre></details>
      ))}
    </div>
  );
}

function History({ agent, state }) {
  const rows = state.activity.filter((a) => a.agentId === agent.id).slice(0, 30);
  if (!rows.length) return <p className="muted">لا يوجد سجل لهذا الوكيل بعد.</p>;
  return <ul className="hist">{rows.map((a) => <li key={a.id}><time dir="ltr">{fmtTime(a.ts)}</time><span>{a.text}</span></li>)}</ul>;
}

/** The agent's professional profile — read straight from src/agents/<agent>/agent.js. */
function Profile({ agent }) {
  const caps = (ids) => (ids || []).map((c) => capabilities[c] || c);
  const Sec = ({ title, children, open }) => <details className="prof" open={open}><summary>{title}</summary>{children}</details>;
  const List = ({ items }) => (items?.length ? <ul className="bul">{items.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="muted small">—</p>);
  return (
    <div className="profile">
      <Sec title="المهام المسموحة"><List items={caps(agent.allowedTasks)} /></Sec>
      <Sec title="الممنوع عليه"><List items={caps(agent.restrictedTasks)} /><p className="muted small">لا أحد من الوكلاء يعتمد أو يوقّع أعمالاً هندسية؛ هذا للمشرف الفني وحده.</p></Sec>
      <Sec title="المدخلات المطلوبة"><List items={agent.requiredInputs} /></Sec>
      <Sec title="المخرجات المتوقعة"><List items={agent.expectedOutputs} /></Sec>
      <Sec title="قائمة الفحص"><List items={agent.reviewChecklist} /></Sec>
      <Sec title="قواعد التصعيد">
        {agent.escalationRules?.length ? <ul className="bul">{agent.escalationRules.map((r) => <li key={r.when}><b>{r.when}</b> ← {r.to === 'supervisor' ? 'المشرف الفني' : r.to}: {r.action}</li>)}</ul> : <p className="muted small">—</p>}
      </Sec>
      <Sec title="الأدوات">
        <ul className="bul">{(agent.availableTools || []).map((t) => <li key={t}>{tools[t]?.label || t} <span className={`tag ${tools[t]?.status}`}>{STATUS_AR[tools[t]?.status] || '—'}</span></li>)}</ul>
      </Sec>
      <Sec title="مصادر المعرفة">
        <ul className="bul">{(agent.knowledgeSources || []).map((k) => <li key={k}>{kbById[k]?.name || k} <span className="tag planned">{STATUS_AR[kbById[k]?.status] || '—'}</span></li>)}</ul>
        <p className="muted small">قواعد المعرفة فارغة حالياً؛ الوكيل لا يستشهد بكود أو مواصفة لم تُرفق له.</p>
      </Sec>
      {agent.futureSplit && <p className="muted small">ملاحظة: يجمع هذا الوكيل تخصصين (ميكانيكا وكهرباء) ومُجهَّز للفصل لاحقاً بموافقتك.</p>}
      <p className="muted small">تعليماته في ملف: <code dir="ltr">src/agents/{agent.folder}/instructions.md</code> · المزوّد: <span dir="ltr">{agent.provider}</span></p>
    </div>
  );
}

export default function AgentCard({ agentId, state, onClose, onAssign, onMeet, toast }) {
  const agent = agents.find((a) => a.id === agentId);
  const s = state.agents[agentId];
  const [view, setView] = useState(null);
  useEffect(() => setView(null), [agentId]);
  const task = s.taskId ? state.tasks.find((t) => t.id === s.taskId) : null;
  const svc = services.find((x) => x.primary === agentId) || services.find((x) => x.supporting.includes(agentId));

  return (
    <aside className="panel right">
      <header className="card-head">
        <AgentDot agent={agent} size={46} />
        <div className="grow"><h2>{agent.name}</h2><small>{agent.title} · {roomById[agent.room].name}</small></div>
        <button className="x" onClick={onClose} aria-label="إغلاق">✕</button>
      </header>
      <div className="panel-body">
        <div className="kv"><span>الحالة</span><StatusPill status={s.status} /></div>
        <div className="kv"><span>المهمة الحالية</span><b>{task ? <><Code>{task.id}</Code> · {stageName[s.stageId] || '—'}</> : 'لا توجد'}</b></div>
        <div className="kv"><span>التخصص</span><b>{agent.discipline}</b></div>

        <div className="actions">
          <button className={view === 'chat' ? 'on' : ''} onClick={() => setView(view === 'chat' ? null : 'chat')}>💬 دردشة</button>
          <button onClick={() => onAssign(svc?.id)}>＋ إسناد مهمة</button>
          <button onClick={() => { const r = engine.requestReview(agentId); toast(r.message, r.ok ? 'ok' : 'warn'); }}>🔍 طلب مراجعة</button>
          <button className={view === 'work' ? 'on' : ''} onClick={() => setView(view === 'work' ? null : 'work')}>📄 عرض العمل</button>
          <button className={view === 'history' ? 'on' : ''} onClick={() => setView(view === 'history' ? null : 'history')}>🕘 سجل المهام</button>
          <button onClick={() => onMeet(agentId)}>👥 اجتماع معه</button>
        </div>

        {view === 'chat' && <Chat agent={agent} state={state} />}
        {view === 'work' && <Work agent={agent} state={state} />}
        {view === 'history' && <History agent={agent} state={state} />}

        {!view && (
          <>
            <h4>المسؤوليات</h4>
            <ul className="bul">{agent.responsibilities.map((r) => <li key={r}>{r}</li>)}</ul>
            <Profile agent={agent} />
          </>
        )}
      </div>
    </aside>
  );
}
