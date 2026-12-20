import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useEngineState } from './ui/useEngine.js';
import SceneView from './ui/SceneView.jsx';
import TopBar from './ui/TopBar.jsx';
import LeftPanel from './ui/LeftPanel.jsx';
import Feed from './ui/Feed.jsx';
import AgentCard from './ui/AgentCard.jsx';
import TaskDetail from './ui/TaskDetail.jsx';
import MeetingPanel from './ui/MeetingPanel.jsx';
import NewRequestModal from './ui/NewRequestModal.jsx';
import DocumentLibrary from './ui/DocumentLibrary.jsx';
import OpsDashboard from './ui/OpsDashboard.jsx';

export default function App() {
  const state = useEngineState();
  const sceneRef = useRef(null);
  const [tab, setTab] = useState('agents');
  const [selection, setSelection] = useState(null); // {kind:'agent'|'task', id}
  const [modal, setModal] = useState(null);         // null | { serviceId? }
  const [toastMsg, setToastMsg] = useState(null);
  const [libOpen, setLibOpen] = useState(false);
  const [opsOpen, setOpsOpen] = useState(false);

  const toast = useCallback((text, tone = 'ok') => {
    setToastMsg({ text, tone, k: Date.now() });
  }, []);
  useEffect(() => {
    if (!toastMsg) return undefined;
    const id = setTimeout(() => setToastMsg(null), 4200);
    return () => clearTimeout(id);
  }, [toastMsg]);

  // Announce new approvals.
  const approvals = state.tasks.filter((t) => t.status === 'awaiting_approval').length;
  const prev = useRef(0);
  useEffect(() => {
    if (approvals > prev.current) toast('مخرج جديد بانتظار اعتمادك — افتح تبويب «الموافقات»', 'warn');
    prev.current = approvals;
  }, [approvals, toast]);

  const select = (sel) => {
    setSelection(sel);
    if (sel?.kind === 'task') setTab((t) => (t === 'approvals' ? t : 'tasks'));
  };

  // Physical px covered by panels (RTL: tabs panel is on the right, detail panel on the left).
  const insets = {
    right: window.innerWidth > 1100 ? 352 : 302,
    left: selection ? (selection.kind === 'task' ? 440 : 392) : 0, // agent / meeting panels are 392 wide
    top: 72, bottom: 200,
  };

  return (
    <div className="app">
      <SceneView
        insets={insets}
        sceneRef={sceneRef}
        selectedAgent={selection?.kind === 'agent' ? selection.id : null}
        onSelectAgent={(id) => { setSelection({ kind: 'agent', id }); setTab('agents'); }}
      />
      <TopBar state={state} onNew={(preset) => setModal(preset || {})} onMeeting={() => setSelection({ kind: 'meeting' })} onLibrary={() => setLibOpen(true)} onOps={() => setOpsOpen(true)} onResetView={() => sceneRef.current?.resetView()} />
      <LeftPanel state={state} tab={tab} setTab={setTab} selection={selection} onSelect={select} onNew={() => setModal({})} />

      {selection?.kind === 'agent' && (
        <AgentCard agentId={selection.id} state={state} toast={toast} onClose={() => setSelection(null)} onAssign={(serviceId) => setModal({ serviceId })} onMeet={(id) => setSelection({ kind: 'meeting', preselect: id })} />
      )}
      {selection?.kind === 'meeting' && (
        <MeetingPanel key={selection.preselect || 'm'} state={state} preselect={selection.preselect} toast={toast} onClose={() => setSelection(null)} />
      )}
      {selection?.kind === 'task' && (
        <TaskDetail taskId={selection.id} state={state} toast={toast} onClose={() => setSelection(null)} />
      )}

      <Feed state={state} onSelect={select} />

      {modal && (
        <NewRequestModal
          preset={modal}
          onClose={() => setModal(null)}
          onCreated={(id) => { setModal(null); setTab('tasks'); setSelection({ kind: 'task', id }); toast(`تم إرسال الطلب ${id} إلى كبير الفنيين`); }}
        />
      )}
      {opsOpen && <OpsDashboard onClose={() => setOpsOpen(false)} onOpenTask={(id) => setSelection({ kind: 'task', id })} />}
      {libOpen && <DocumentLibrary toast={toast} onClose={() => setLibOpen(false)} />}
      {toastMsg && <div className={`toast ${toastMsg.tone}`} key={toastMsg.k}>{toastMsg.text}</div>}
    </div>
  );
}
