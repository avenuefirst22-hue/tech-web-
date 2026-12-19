import React, { useMemo, useState } from 'react';
import { engine } from '../engine/index.js';
import { previewWorkflow, involvedAgents } from '../engine/resolve.js';
import { services } from '../config/services.js';
import { clients, projects, priorities } from '../config/demo.js';
import { AgentDot, Code } from './common.jsx';
import { useEngineState } from './useEngine.js';
import VoiceRecorder from './VoiceRecorder.jsx';
import { IMPORT_ACCEPT } from '../lib/office.js';
import { makeAttachment, sendableSize, transcribe, fmtSize, LIMITS } from '../lib/media.js';

const samples = {
  'drawing-review': 'مراجعة مخططات الأدوار المتكررة (معماري/إنشائي/MEP) للإصدار الأخير قبل الاعتماد للتنفيذ، مع التركيز على التعارضات عند فتحات المصاعد.',
  'material-submittal': 'اعتماد حديد تسليح عالي المقاومة مقترح من المقاول لأعمال الأساسات والأعمدة، مرفق شهادات الاختبار وبيان المورد.',
};

export default function NewRequestModal({ preset, onClose, onCreated }) {
  const [clientId, setClientId] = useState(clients[0].id);
  const clientProjects = projects.filter((p) => p.clientId === clientId);
  const [projectId, setProjectId] = useState(clientProjects[0].id);
  const [serviceId, setServiceId] = useState(preset?.serviceId || services[0].id);
  const [priority, setPriority] = useState('normal');
  const [description, setDescription] = useState('');
  const [atts, setAtts] = useState([]);       // images, PDFs, other files and voice notes
  const [msg, setMsg] = useState('');
  const [busyId, setBusyId] = useState(null);   // voice note being transcribed
  const live = !useEngineState().simulated;

  const service = services.find((s) => s.id === serviceId);
  const project = projects.find((p) => p.id === projectId);
  const flow = useMemo(() => previewWorkflow(serviceId), [serviceId]);
  const team = useMemo(() => involvedAgents(serviceId), [serviceId]);
  const valid = description.trim().length >= 8;

  const changeClient = (id) => { setClientId(id); setProjectId(projects.find((p) => p.clientId === id).id); };
  const submit = (e) => {
    e.preventDefault();
    if (!valid) return;
    const id = engine.createTask({ clientId, projectId, serviceId, priority, description: description.trim(), documents: atts.map((a) => a.name), attachments: atts });
    onCreated(id);
  };

  const addFiles = async (list) => {
    setMsg('');
    const next = [];
    for (const f of list) next.push(await makeAttachment(f));
    const all = [...atts, ...next];
    if (sendableSize(all) > LIMITS.sendableBytes) {
      setMsg('حجم الصور وملفات PDF يتجاوز 3 ميجابايت. أُضيفت للطلب لكن لن تُرسل للنموذج كلها.');
    }
    setAtts(all);
  };
  const remove = (id) => setAtts(atts.filter((a) => a.id !== id));
  const toText = async (a) => {
    setBusyId(a.id); setMsg('');
    try {
      const text = (await transcribe(a)).trim();
      if (!text) throw new Error('لم يُفهم أي كلام في المقطع.');
      setAtts((cur) => cur.map((x) => (x.id === a.id ? { ...x, transcript: text } : x)));
      setDescription((d) => (d.trim() ? `${d.trim()}\n${text}` : text));
    } catch (e) { setMsg(`تعذر التفريغ النصي: ${e.message}`); }
    setBusyId(null);
  };

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal" onSubmit={submit}>
        <header><h2>طلب جديد</h2><button type="button" className="x" onClick={onClose} aria-label="إغلاق">✕</button></header>
        <div className="modal-grid">
          <div className="fields">
            <label>العميل
              <select value={clientId} onChange={(e) => changeClient(e.target.value)}>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            </label>
            <label>المشروع
              <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>{clientProjects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            </label>
            <fieldset>
              <legend>نوع الخدمة</legend>
              <div className="svc">
                {services.map((s) => (
                  <button type="button" key={s.id} className={s.id === serviceId ? 'on' : ''} onClick={() => setServiceId(s.id)}>
                    <b>{s.name}</b><small>{s.deliverable}</small>
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend>الأولوية</legend>
              <div className="seg wide">
                {priorities.map((p) => <button type="button" key={p.id} className={priority === p.id ? 'on' : ''} style={{ '--c': p.color }} onClick={() => setPriority(p.id)}>{p.name}</button>)}
              </div>
            </fieldset>
            <label>وصف الطلب
              <textarea rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="اشرح المطلوب بإيجاز…" />
              <button type="button" className="link-btn" onClick={() => setDescription(samples[serviceId] || '')}>تعبئة مثال تجريبي</button>
            </label>
            <div className="field">المرفقات / الاستيراد (صور · PDF · Word · Excel · CAD · ملاحظات صوتية)
              <input type="file" multiple accept={`image/*,application/pdf,.pdf,.doc,.xls,${IMPORT_ACCEPT}`} onChange={(e) => { addFiles([...e.target.files]); e.target.value = ''; }} />
              <VoiceRecorder onRecorded={(a) => setAtts((cur) => [...cur, a])} />
              <small className="muted">
                {live ? 'الصور وملفات PDF (حتى 3 ميجابايت) تُرسل للنموذج ليقرأها، ونصوص ملفات Word وExcel وCAD (DXF/DWG/STEP/IGES/STL) تُستخرج وتُرسل نصاً، والملاحظة الصوتية يمكن تفريغها نصاً.'
                  : 'وضع المحاكاة: الملفات تُحفظ في المتصفح فقط ولا يقرؤها أي نموذج.'}
              </small>
              {msg && <small className="voice-err">{msg}</small>}
              {atts.length > 0 && (
                <ul className="atts">
                  {atts.map((a) => (
                    <li key={a.id}>
                      {a.kind === 'image' && <img src={a.url} alt="" />}
                      <div className="att-main">
                        <b>{a.kind === 'pdf' ? '📕 ' : a.kind === 'audio' ? '🎙 ' : a.kind === 'image' ? '🖼 ' : '📎 '}{a.name}</b>
                        <small>{fmtSize(a.size)}{a.seconds ? ` · ${a.seconds} ث` : ''}</small>
                        {a.extractNote && <small className={a.extractWarn ? 'voice-err' : 'muted'}>{a.extractNote}{!a.extractWarn && !live ? ' (يستخدمه الوكلاء الحقيقيون فقط)' : ''}</small>}
                        {a.kind === 'audio' && <audio controls src={a.url} />}
                        {a.kind === 'audio' && live && !a.transcript && (
                          <button type="button" className="link-btn" disabled={busyId === a.id} onClick={() => toText(a)}>{busyId === a.id ? 'جارٍ التفريغ…' : 'تفريغ نصي وإضافته للوصف'}</button>
                        )}
                        {a.transcript && <small className="muted">تم التفريغ: {a.transcript}</small>}
                      </div>
                      <button type="button" className="x" onClick={() => remove(a.id)} aria-label="حذف المرفق">✕</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <aside className="preview">
            <h3>معاينة سير العمل</h3>
            <ol className="flow">
              {flow.map(({ stage, agents }, i) => (
                <li key={stage.id}>
                  <span>{i + 1}</span>
                  <b>{stage.name}</b>
                  <small>{stage.actor.human ? 'المشرف الفني' : agents.map((a) => a.short).join('، ')}</small>
                </li>
              ))}
            </ol>
            <h3>الوكلاء المشاركون ({team.length})</h3>
            <div className="team">{team.map((a) => <span key={a.id} title={a.name}><AgentDot agent={a} size={26} />{a.short}</span>)}</div>
            <h3>المخرج</h3>
            <p className="small">{service.deliverable}<br /><Code>{project.code}-TEC-{service.prefix}-0001 Rev A</Code></p>
          </aside>
        </div>
        <footer>
          <span className="muted small">{live ? '⚠ وكلاء حقيقيون — المخرجات تحتاج اعتمادك' : '⚠ تجريبي · محاكاة — لا تُستدعى نماذج حقيقية'}</span>
          <button type="button" className="ghost" onClick={onClose}>إلغاء</button>
          <button className="primary" disabled={!valid}>إرسال الطلب</button>
        </footer>
      </form>
    </div>
  );
}
