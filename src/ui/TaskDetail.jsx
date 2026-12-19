import React, { useState } from 'react';
import { engine } from '../engine/index.js';
import { agentById } from '../engine/layout.js';
import { services } from '../config/services.js';
import { projects, clients } from '../config/demo.js';
import { maxRevisionLoops } from '../config/workflow.js';
import { brand } from '../config/brand.js';
import { TaskPill, Code, priorityById, downloadDeliverable, exportDeliverableAs } from './common.jsx';
import Markdown from './Markdown.jsx';

function Approval({ task, toast }) {
  const [mode, setMode] = useState(null); // 'revise' | 'reject'
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState(false);
  const canRevise = task.revisionCount < maxRevisionLoops;

  const submit = () => {
    if (mode === 'revise') {
      if (!engine.requestRevision(task.id, note.trim())) toast('استُنفدت جولة التعديل المسموحة لهذه المهمة.', 'warn');
    } else engine.reject(task.id, note.trim());
    setMode(null); setNote('');
  };

  return (
    <section className="approval">
      <h3>قرار المشرف الفني</h3>
      <p className="muted small">المخرج المقترح: <Code>{task.draft.docNo} Rev {task.draft.rev}</Code></p>
      <button className="link-btn" onClick={() => setPreview(!preview)}>{preview ? 'إخفاء المسودة ▴' : 'معاينة المسودة ▾'}</button>
      {preview && <div className="draft"><Markdown text={task.draft.markdown} /></div>}

      {!mode && (
        <div className="decide">
          <button className="ok" onClick={() => engine.approve(task.id)}>✓ اعتماد</button>
          <button className="warn" disabled={!canRevise} onClick={() => setMode('revise')} title={canRevise ? '' : 'استُخدمت جولة التعديل المسموحة'}>↺ طلب تعديل</button>
          <button className="danger" onClick={() => setMode('reject')}>✕ رفض</button>
        </div>
      )}
      {!canRevise && !mode && <p className="muted small">استُخدمت جولة التعديل المسموحة ({maxRevisionLoops}).</p>}
      {mode && (
        <div className="note">
          <label>{mode === 'revise' ? 'ما التعديل المطلوب؟' : 'سبب الرفض (اختياري)'}</label>
          <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} autoFocus />
          <div className="decide">
            <button className={mode === 'revise' ? 'warn' : 'danger'} onClick={submit} disabled={mode === 'revise' && !note.trim()}>
              {mode === 'revise' ? 'إرسال طلب التعديل' : 'تأكيد الرفض'}
            </button>
            <button className="ghost" onClick={() => setMode(null)}>إلغاء</button>
          </div>
        </div>
      )}
    </section>
  );
}

export default function TaskDetail({ taskId, state, onClose, toast }) {
  const task = state.tasks.find((t) => t.id === taskId);
  const [open, setOpen] = useState({});
  if (!task) return null;
  const svc = services.find((s) => s.id === task.request.serviceId);
  const project = projects.find((p) => p.id === task.request.projectId);
  const client = clients.find((c) => c.id === project.clientId);
  const dl = state.deliverables.find((d) => d.id === task.deliverableId);
  const pr = priorityById[task.request.priority];

  return (
    <aside className="panel right wide">
      <header className="card-head">
        <div className="grow">
          <h2>{svc.name}</h2>
          <small><Code>{task.id}</Code> · {project.name}</small>
        </div>
        <TaskPill status={task.status} />
        <button className="x" onClick={onClose} aria-label="إغلاق">✕</button>
      </header>
      <div className="panel-body">
        <div className="kv"><span>العميل</span><b>{client.name}</b></div>
        <div className="kv"><span>الأولوية</span><span className="pill" style={{ '--c': pr.color }}><i />{pr.name}</span></div>
        {task.request.description && <p className="desc">{task.request.description}</p>}
        {task.revisionCount > 0 && <div className="loop-note">↺ جولة تعديل بطلب المشرف: «{task.supervisorNote}»</div>}

        {task.status === 'awaiting_approval' && task.draft && <Approval task={task} toast={toast} />}

        {dl && (
          <section className="deliverable">
            <h3>المخرج الصادر</h3>
            <div className="docno"><Code>{dl.docNo} Rev {dl.rev}</Code></div>
            <div className="decide">
              <button className="primary" onClick={() => downloadDeliverable(dl)}>⬇ تنزيل (Markdown)</button>
              <button className="ghost" onClick={() => setOpen({ ...open, _dl: !open._dl })}>{open._dl ? 'إخفاء' : 'معاينة'}</button>
            </div>
            <div className="decide export-row">
              <small className="muted">تصدير إلى:</small>
              <button className="mini" onClick={() => exportDeliverableAs(dl, 'docx').catch((e) => toast(`تعذر التصدير: ${e.message}`, 'warn'))}>📄 Word</button>
              <button className="mini" onClick={() => exportDeliverableAs(dl, 'xlsx').catch((e) => toast(`تعذر التصدير: ${e.message}`, 'warn'))}>📊 Excel</button>
              <button className="mini" onClick={() => exportDeliverableAs(dl, 'dxf').catch((e) => toast(`تعذر التصدير: ${e.message}`, 'warn'))} title="DXF يفتحه أي إصدار من AutoCAD">📐 CAD (DXF)</button>
            </div>
            {open._dl && <div className="draft"><Markdown text={dl.markdown} /></div>}
          </section>
        )}

        <h3>مراحل سير العمل</h3>
        <ol className="stepper">
          {task.stages.map((s, i) => (
            <li key={s.id} className={s.status}>
              <span className="mark">{s.status === 'done' ? '✓' : s.status === 'rejected' ? '✕' : i + 1}</span>
              <div className="step-body" onClick={() => s.output && setOpen({ ...open, [s.id]: !open[s.id] })}>
                <div className="step-top">
                  <b>{s.name}</b>
                  {s.loops > 0 && <em className="loop">جولة {s.loops + 1}</em>}
                </div>
                <small>
                  {s.id === 'supervisor' ? brand.supervisor.name : s.actorIds.map((id) => agentById[id]?.short).join('، ')}
                  {s.summary && ` — ${s.summary}`}
                </small>
                {open[s.id] && s.output && <pre>{s.output}</pre>}
              </div>
            </li>
          ))}
        </ol>

        <h3>معايير القبول</h3>
        <ul className="bul">{svc.acceptance.map((a) => <li key={a}>{a}</li>)}</ul>
      </div>
    </aside>
  );
}
