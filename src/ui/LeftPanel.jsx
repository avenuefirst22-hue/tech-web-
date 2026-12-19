import React, { useState } from 'react';
import { agents } from '../config/agents.js';
import { stages } from '../config/workflow.js';
import { services } from '../config/services.js';
import { projects } from '../config/demo.js';
import { t } from '../i18n/ar.js';
import { AgentDot, StatusPill, TaskPill, Code, priorityById, downloadDeliverable } from './common.jsx';

const serviceName = Object.fromEntries(services.map((s) => [s.id, s.short]));
const projectCode = Object.fromEntries(projects.map((p) => [p.id, p.code]));

function AgentsTab({ state, selection, onSelect }) {
  return (
    <div className="list">
      {agents.map((a) => {
        const s = state.agents[a.id];
        const stage = s.stageId ? stages.find((x) => x.id === s.stageId)?.name : null;
        return (
          <button key={a.id} className={`row ${selection?.kind === 'agent' && selection.id === a.id ? 'sel' : ''}`} onClick={() => onSelect({ kind: 'agent', id: a.id })}>
            <AgentDot agent={a} />
            <div className="grow">
              <b>{a.name}</b>
              <small>{stage ? `${stage} · ${s.taskId}` : a.title}</small>
            </div>
            <StatusPill status={s.status} />
          </button>
        );
      })}
    </div>
  );
}

function TasksTab({ state, selection, onSelect, onNew }) {
  if (!state.tasks.length)
    return <div className="empty"><p>لا توجد مهام بعد.</p><button className="primary" onClick={() => onNew()}>＋ إنشاء طلب</button></div>;
  return (
    <div className="list">
      {state.tasks.map((tk) => {
        const done = tk.stages.filter((s) => s.status === 'done').length;
        return (
          <button key={tk.id} className={`row col ${selection?.kind === 'task' && selection.id === tk.id ? 'sel' : ''}`} onClick={() => onSelect({ kind: 'task', id: tk.id })}>
            <div className="row-top"><b><Code>{tk.id}</Code> · {serviceName[tk.request.serviceId]}</b><TaskPill status={tk.status} /></div>
            <small>{projectCode[tk.request.projectId]} · الأولوية: {priorityById[tk.request.priority]?.name}</small>
            <div className="bar"><i style={{ width: `${(done / tk.stages.length) * 100}%` }} /></div>
            <small>{done} / {tk.stages.length} مراحل{tk.status === 'running' ? ` · ${tk.stages[tk.stageIndex]?.name}` : ''}</small>
          </button>
        );
      })}
    </div>
  );
}

function ApprovalsTab({ state, selection, onSelect }) {
  const pending = state.tasks.filter((x) => x.status === 'awaiting_approval');
  if (!pending.length)
    return <div className="empty"><p>لا توجد مخرجات بانتظار اعتمادك.</p><small>ستظهر هنا عند وصول المهام إلى مرحلة اعتماد المشرف الفني.</small></div>;
  return (
    <div className="list">
      {pending.map((tk) => (
        <button key={tk.id} className={`row col attn ${selection?.kind === 'task' && selection.id === tk.id ? 'sel' : ''}`} onClick={() => onSelect({ kind: 'task', id: tk.id })}>
          <div className="row-top"><b>{serviceName[tk.request.serviceId]}</b><span className="pill" style={{ '--c': '#f0a93b' }}><i />بانتظارك</span></div>
          <small><Code>{tk.draft?.docNo} Rev {tk.draft?.rev}</Code></small>
          <small>{tk.id} · {projectCode[tk.request.projectId]}</small>
        </button>
      ))}
    </div>
  );
}

function DocumentsTab({ state, onSelect }) {
  const [q, setQ] = useState('');
  const docs = state.documents.filter((d) => !q || `${d.code} ${d.title} ${d.type}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="docs">
      <input className="search" placeholder="بحث في المستندات…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="list">
        {docs.map((d) => {
          const dl = d.source === 'deliverable' ? state.deliverables.find((x) => x.id === d.id) : null;
          return (
            <div key={d.id} className={`row col doc ${dl ? 'issued' : ''}`} onClick={() => d.taskId && onSelect({ kind: 'task', id: d.taskId })}>
              <div className="row-top"><b><Code>{d.code}</Code></b><span className="tag">{d.type}</span></div>
              <small>{d.title}</small>
              <div className="row-top"><small>Rev <Code>{d.rev}</Code> · {d.project}</small>
                {dl && <button className="mini" onClick={(e) => { e.stopPropagation(); downloadDeliverable(dl); }}>⬇ تنزيل</button>}
                {d.url && <a className="mini" href={d.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>فتح الملف</a>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function LeftPanel({ state, tab, setTab, selection, onSelect, onNew }) {
  const approvals = state.tasks.filter((x) => x.status === 'awaiting_approval').length;
  const tabs = ['agents', 'tasks', 'approvals', 'documents'];
  return (
    <aside className="panel left">
      <nav className="tabs" role="tablist">
        {tabs.map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {t.tabs[k]}
            {k === 'approvals' && approvals > 0 && <em className="badge">{approvals}</em>}
          </button>
        ))}
      </nav>
      <div className="panel-body">
        {tab === 'agents' && <AgentsTab state={state} selection={selection} onSelect={onSelect} />}
        {tab === 'tasks' && <TasksTab state={state} selection={selection} onSelect={onSelect} onNew={onNew} />}
        {tab === 'approvals' && <ApprovalsTab state={state} selection={selection} onSelect={onSelect} />}
        {tab === 'documents' && <DocumentsTab state={state} onSelect={onSelect} />}
      </div>
    </aside>
  );
}
