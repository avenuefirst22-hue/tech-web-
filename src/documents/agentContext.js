// ─────────────────────────────────────────────────────────────
// Turns library retrieval into the `excerpts` an agent receives. Retrieval is done AS the agent
// (its discipline collections + explicit assignments + project isolation — see permissions.js),
// so an agent can only ever be shown what it is allowed to read.
// Each passage is prefixed with its locator in [ ] so the model can cite it, and each document
// header states approval status and read quality so weak sources are visibly weak.
// ─────────────────────────────────────────────────────────────
import { agentPrincipal } from './permissions.js';

const APPROVAL_AR = { approved: 'معتمد', draft: 'مسودة', 'for-review': 'قيد المراجعة', superseded: 'مستبدل', unknown: 'حالة الاعتماد غير معروفة' };
const QUALITY_AR = { good: '', partial: ' — قراءة جزئية', ocr: ' — نص OCR', 'ocr-weak': ' — نص OCR ضعيف الثقة' };

export function libraryExcerpts(store, { agent, projectId, query, limit = 6, perDoc = 3, maxChars = 3500 }) {
  if (!store || !agent || !projectId) return [];
  const principal = agentPrincipal(agent);
  const { hits } = store.retrieve(query, { principal, projectId, limit: limit * perDoc });
  // documents a human explicitly assigned to this agent are always offered, even if the query misses them
  const assigned = store.list({ projectId }).filter((d) => d.assignedAgents.includes(agent.id) && !hits.some((h) => h.docId === d.id));
  const extra = assigned.flatMap((d) => store.chunks.filter((c) => c.docId === d.id).slice(0, 2).map((c) => store.citation(d, c, 0)));

  const byDoc = new Map();
  [...hits, ...extra].forEach((h) => { (byDoc.get(h.docId) || byDoc.set(h.docId, []).get(h.docId)).push(h); });
  return [...byDoc.values()].slice(0, limit).map((hs) => {
    const h0 = hs[0];
    const name = `${h0.documentNumber || h0.title}${h0.revision ? ` Rev ${h0.revision}` : ''} — ${h0.title}`.slice(0, 120);
    const head = `(${APPROVAL_AR[h0.approvalStatus] || h0.approvalStatus}${QUALITY_AR[h0.readQuality] || ''})`;
    const body = hs.slice(0, perDoc).map((h) => `[${h.locatorText}] ${h.evidence}`).join('\n');
    return { name, text: `${head}\n${body}`.slice(0, maxChars) };
  });
}
