// Interface strings shared across components (Arabic only for now).
// Add `en.js` + a language switch here later; components import from this file.
export const t = {
  agentStatus: { idle: 'متاح', working: 'يعمل', collaborating: 'يتعاون', reviewing: 'يراجع', waiting: 'بانتظار القرار', done: 'مكتمل' },
  taskStatus: { running: 'جارية', awaiting_approval: 'بانتظار الاعتماد', completed: 'مكتملة', rejected: 'مرفوضة', blocked: 'معطّلة — ناقص مدخلات', failed: 'فشل — بانتظار قرارك', cancelled: 'ملغاة' },
  stageStatus: { pending: 'قيد الانتظار', active: 'جارٍ', done: 'مكتمل', rejected: 'مرفوض' },
  tabs: { agents: 'الوكلاء', tasks: 'المهام', approvals: 'الموافقات', documents: 'المستندات' },
  simBadge: 'تجريبي · محاكاة',
};

export const fmtTime = (ts) => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
