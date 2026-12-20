import React, { useState } from 'react';
import { engine } from '../engine/index.js';
import { lifecycleOf, LIFECYCLE_AR } from '../engine/lifecycle.js';
import { deliverablePrintHtml, printHtml } from '../deliverables/print.js';
import { agentById } from '../engine/layout.js';
import { services } from '../config/services.js';
import { projects, clients } from '../config/demo.js';
import { maxRevisionLoops } from '../config/workflow.js';
import { brand } from '../config/brand.js';
import { TaskPill, Code, priorityById, downloadDeliverable, exportDeliverableAs } from './common.jsx';
import Markdown from './Markdown.jsx';
import { renderReport } from '../engine/report.js';
import { capabilities } from '../agents/capabilities.js';
import { KIND_LABEL } from '../engine/collaboration.js';

const SOURCE = { live: ['حقيقي', 'live'], simulated: ['محاكاة', 'simulated'], fallback: ['محاكاة بسبب خطأ', 'fallback'], blocked: ['لم تُنفَّذ', 'fallback'] };
const ROLE = { primary: 'رئيسي', supporting: 'داعم', consulted: 'مستشار' };
const DECISION = { approve: 'اعتماد', revise: 'طلب تعديل', reject: 'رفض' };

function Approval({ task, toast }) {
  const [mode, setMode] = useState(null); // 'revise' | 'reject'
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState(false);
  const [comment, setComment] = useState('');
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
      {task.draft.gates && (
        <details className="prof" open={!task.draft.gates.passed}>
          <summary>قائمة فحص الجودة قبل الاعتماد — {task.draft.gates.passed ? 'اجتازت' : 'بها بنود فاشلة/تنبيهات'}</summary>
          <ul className="bul">{task.draft.gates.gates.map((x) => (
            <li key={x.id} style={{ color: x.status === 'fail' ? '#ff9a92' : x.status === 'warn' ? '#f0c36a' : undefined }}>
              {{ pass: '✅', warn: '⚠', fail: '❌', na: '—' }[x.status]} <b>{x.label}</b>{x.detail ? <span className="muted"> — {x.detail}</span> : null}
            </li>))}</ul>
        </details>
      )}
      <button className="link-btn" onClick={() => setPreview(!preview)}>{preview ? 'إخفاء المسودة ▴' : 'معاينة المسودة ▾'}</button>
      <button className="link-btn" onClick={() => { if (!printHtml(deliverablePrintHtml(task.draft, { approved: false }))) toast('اسمح بالنوافذ المنبثقة ثم أعد المحاولة', 'warn'); }}> 🖨 طباعة المسودة (موسومة بالانتظار)</button>
      {preview && <div className="draft"><Markdown text={task.draft.markdown} /></div>}

      {!mode && (
        <div className="note">
          <label>تعليق المشرف (اختياري — يُسجَّل مع القرار وفي المخرج)</label>
          <textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} />
          <div className="decide"><button className="ghost" disabled={!comment.trim()} onClick={() => { if (engine.addComment(task.id, comment)) setComment(''); }}>حفظ التعليق دون قرار</button></div>
        </div>
      )}
      {!mode && (
        <div className="decide">
          <button className="ok" onClick={() => engine.approve(task.id, comment)}>✓ اعتماد</button>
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

/** The Chief's plan (src/engine/orchestrator.js), produced before any agent starts. */
function Plan({ task }) {
  const plan = task.plan;
  if (!plan) return null;
  return (
    <details className="prof" open>
      <summary>خطة الوكيل الرئيسي</summary>
      <ul className="bul">
        {plan.disciplines.map((d) => <li key={d.agentId}><b>{agentById[d.agentId]?.short}</b> — {ROLE[d.role]}: {capabilities[d.capability] || d.capability}</li>)}
      </ul>
      {plan.missingInformation.length > 0 && <><h4>معلومات ناقصة</h4><ul className="bul">{plan.missingInformation.map((m) => <li key={m}>{m}</li>)}</ul></>}
      {plan.violations.length > 0 && <p className="loop-note">⛔ إسناد غير مسموح: {plan.violations.map((v) => v.reason).join('؛ ')}</p>}
    </details>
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
        <span className="pill" style={{ '--c': '#8fa3bb' }} title="مرحلة دورة حياة المهمة"><i />{LIFECYCLE_AR[lifecycleOf(task)]}</span>
        <button className="x" onClick={onClose} aria-label="إغلاق">✕</button>
      </header>
      <div className="panel-body">
        <div className="kv"><span>العميل</span><b>{client.name}</b></div>
        <div className="kv"><span>الأولوية</span><span className="pill" style={{ '--c': pr.color }}><i />{pr.name}</span></div>
        {task.request.description && <p className="desc">{task.request.description}</p>}
        {task.revisionCount > 0 && <div className="loop-note">↺ جولة تعديل بطلب المشرف: «{task.supervisorNote}»</div>}

        <Plan task={task} />
        {task.escalations?.length > 0 && (
          <section className="escal">
            <h3>مُصعَّد إلى المشرف ({task.escalations.length})</h3>
            <ul className="bul">{task.escalations.map((e) => <li key={`${e.origin || 'e'}-${e.id}`}><b>{agentById[e.from]?.short || e.from} ← {agentById[e.to]?.short || e.to}:</b> {e.question} <span className="muted">— {e.reason}</span></li>)}</ul>
          </section>
        )}
        {task.collab?.length > 0 && (
          <details className="prof">
            <summary>تعاون الوكلاء ({task.collab.length})</summary>
            <ul className="collab-log">{task.collab.map((m) => (
              <li key={m.id}>
                <b>{agentById[m.from]?.short} ← {agentById[m.to]?.short}</b> <em>{KIND_LABEL[m.kind]}</em>
                <p>{m.question}</p>
                <p className={m.status === 'resolved' ? 'ans ok' : 'ans bad'}>{m.answer} {m.source === 'simulated' && <span className="tag simulated">محاكاة</span>}</p>
              </li>))}
            </ul>
          </details>
        )}

        {task.status === 'blocked' && task.blocker && <BlockedPanel task={task} toast={toast} />}
        {task.status === 'failed' && task.failure && <FailurePanel task={task} toast={toast} />}
        {task.mode === 'demo' && <div className="loop-note">⚠ هذه المهمة حُوِّلت إلى وضع المحاكاة بقرار المشرف بعد فشل المزوّد الحقيقي — مخرجاتها غير حقيقية.</div>}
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
              <button className="mini" onClick={() => { if (!printHtml(deliverablePrintHtml(dl, { approved: true, preparedBy: task.stages.flatMap((s) => s.actorIds).filter((v, i, a) => a.indexOf(v) === i).map((id) => agentById[id]?.name).filter(Boolean) }))) toast('اسمح بالنوافذ المنبثقة ثم أعد المحاولة', 'warn'); }} title="تُفتح صفحة A4 جاهزة؛ اختر «حفظ كـ PDF» من نافذة الطباعة">🖨 PDF (طباعة)</button>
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
                  {s.source && SOURCE[s.source] && <span className={`tag ${SOURCE[s.source][1]}`} title={s.model ? `${s.provider} · ${s.model}` : ''}>{SOURCE[s.source][0]}</span>}
                </div>
                <small>
                  {s.id === 'supervisor' ? brand.supervisor.name : s.actorIds.map((id) => agentById[id]?.short).join('، ')}
                  {s.summary && ` — ${s.summary}`}
                </small>
                {open[s.id] && s.output && <pre>{s.output}</pre>}
                {open[s.id] && s.reports?.length > 0 && (
                  <div className="reports" onClick={(e) => e.stopPropagation()}>
                    {s.reports.map((r) => (
                      <details key={r.agentId}>
                        <summary>التقرير الكامل — {agentById[r.agentId]?.name} (12 قسماً)</summary>
                        <Markdown text={renderReport(r.report, { taskLabel: `${task.id} · ${s.name} · ${svc.name}`, discipline: agentById[r.agentId]?.discipline })} />
                      </details>
                    ))}
                  </div>
                )}
                {s.usage && <small className="muted" dir="ltr">{s.provider}/{s.model} · in {s.usage.inputTokens} · out {s.usage.outputTokens}</small>}
              </div>
            </li>
          ))}
        </ol>

        {(task.usage?.calls > 0 || task.apiErrors > 0) && (
          <p className="muted small" dir="ltr">tokens in {task.usage.inputTokens} · out {task.usage.outputTokens} · calls {task.usage.calls}{task.apiErrors ? ` · api errors ${task.apiErrors}` : ''}</p>
        )}
        {(task.decisions?.length > 0 || task.comments?.length > 0) && (
          <details className="prof"><summary>سجل قرارات المشرف وتعليقاته</summary>
            <ul className="bul">
              {task.decisions.map((d, i) => <li key={`d${i}`}><b>{DECISION[d.type]}</b> (Rev {d.rev}){d.note ? `: «${d.note}»` : ''}</li>)}
              {task.comments.map((c, i) => <li key={`c${i}`}>تعليق: «{c.text}»</li>)}
            </ul>
          </details>
        )}

        <h3>معايير القبول</h3>
        <ul className="bul">{svc.acceptance.map((a) => <li key={a}>{a}</li>)}</ul>
      </div>
    </aside>
  );
}

/** A LIVE stage failed. The real error is shown; nothing simulated was substituted. The supervisor decides. */
function FailurePanel({ task, toast }) {
  const f = task.failure;
  const act = (d) => { const r = engine.resolveFailure(task.id, d); if (!r.ok) toast?.(r.message, 'warn'); };
  return (
    <section className="escal" role="alert">
      <h3>⛔ فشل تنفيذ مرحلة «{f.stageName}»</h3>
      <p><b>الخطأ الفعلي:</b> {f.message} <span className="muted" dir="ltr">({f.code})</span></p>
      <p className="muted">لم يُستبدل بأي محتوى محاكى. {f.recoverable ? 'الخطأ قابل للتعافي — إعادة المحاولة قد تنجح.' : 'الخطأ غير قابل للتعافي تلقائياً (إعدادات أو حدود) — إعادة المحاولة قد تفشل مجدداً.'}</p>
      <div className="row" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="primary" onClick={() => act('retry')}>↻ إعادة المحاولة</button>
        <button onClick={() => act('demo')} title="تكمل هذه المهمة فقط بمحتوى محاكى موسوم بوضوح">التحويل إلى وضع المحاكاة لهذه المهمة</button>
        <button className="danger" onClick={() => act('cancel')}>إلغاء المهمة</button>
      </div>
    </section>
  );
}

/** BLOCKED: the task cannot start without documents. Nothing is assumed; the supervisor supplies or cancels. */
function BlockedPanel({ task, toast }) {
  const [names, setNames] = useState('');
  const b = task.blocker;
  const provide = () => {
    const r = engine.resolveBlock(task.id, { type: 'provide', documents: names.split(/[\n،,]/) });
    if (!r.ok) toast?.(r.message, 'warn'); else setNames('');
  };
  return (
    <section className="escal" role="alert">
      <h3>⛔ المهمة معطّلة — مدخلات ناقصة</h3>
      <p>{b.reason}</p>
      {b.missing?.length > 0 && <ul className="bul">{b.missing.map((m) => <li key={m}>{m}</li>)}</ul>}
      <textarea rows={2} placeholder="أسماء المستندات المُقدَّمة (سطر لكل مستند أو مفصولة بفاصلة)…" value={names} onChange={(e) => setNames(e.target.value)} />
      <div className="row" style={{ display: 'flex', gap: 8, marginTop: 6 }}>
        <button className="primary" onClick={provide}>إضافة والمتابعة</button>
        <button className="danger" onClick={() => engine.resolveBlock(task.id, { type: 'cancel' })}>إلغاء المهمة</button>
      </div>
    </section>
  );
}
