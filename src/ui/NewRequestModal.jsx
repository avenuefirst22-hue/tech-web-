import React, { useMemo, useState } from 'react';
import { engine } from '../engine/index.js';
import { previewWorkflow, involvedAgents } from '../engine/resolve.js';
import { services } from '../config/services.js';
import { clients, projects, priorities } from '../config/demo.js';
import { AgentDot, Code } from './common.jsx';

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
  const [files, setFiles] = useState([]);

  const service = services.find((s) => s.id === serviceId);
  const project = projects.find((p) => p.id === projectId);
  const flow = useMemo(() => previewWorkflow(serviceId), [serviceId]);
  const team = useMemo(() => involvedAgents(serviceId), [serviceId]);
  const valid = description.trim().length >= 8;

  const changeClient = (id) => { setClientId(id); setProjectId(projects.find((p) => p.clientId === id).id); };
  const submit = (e) => {
    e.preventDefault();
    if (!valid) return;
    const id = engine.createTask({ clientId, projectId, serviceId, priority, description: description.trim(), documents: files });
    onCreated(id);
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
            <label>المستندات
              <input type="file" multiple onChange={(e) => setFiles([...e.target.files].map((f) => f.name))} />
              <small className="muted">في العرض التجريبي تُسجَّل أسماء الملفات فقط ولا تُرفع.</small>
              {files.length > 0 && <ul className="chips">{files.map((f) => <li key={f}>{f}</li>)}</ul>}
            </label>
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
          <span className="muted small">⚠ تجريبي · محاكاة — لا تُستدعى نماذج حقيقية</span>
          <button type="button" className="ghost" onClick={onClose}>إلغاء</button>
          <button className="primary" disabled={!valid}>إرسال الطلب</button>
        </footer>
      </form>
    </div>
  );
}
