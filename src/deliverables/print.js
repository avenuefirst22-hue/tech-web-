// Bridge: an existing Markdown deliverable/draft → branded, print-ready A4 RTL page (user saves it as PDF).
// A draft keeps the red AI-GENERATED marking; only an ISSUED deliverable (approved by the supervisor) loses it.
import { parseMd } from '../lib/office.js';
import { printableHtml } from './index.js';

export function markdownToSections(md) {
  const blocks = parseMd(md); const sections = []; let cur = null;
  const open = (title) => { cur = { title, items: [], table: null }; sections.push(cur); };
  for (const b of blocks) {
    if (b.t === 'h') { if (b.l === 1) continue; open(b.text.replace(/\*\*/g, '')); continue; }
    if (!cur) open('نظرة عامة');
    if (b.t === 'table') cur.table = b.rows; else cur.items.push(String(b.text).replace(/\*\*/g, '').replace(/^>\s*/, ''));
  }
  return sections.map((s) => ({ title: s.title, items: s.table ? undefined : s.items, table: s.table || undefined, ...(s.table && s.items.length ? { html: `<ul>${s.items.map((x) => `<li>${x.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</li>`).join('')}</ul>` } : {}) }));
}

/** d: { title, docNo, rev, project, markdown } ; approved: true only for an issued deliverable. */
export function deliverablePrintHtml(d, { approved = false, preparedBy = [], reviewedBy = null } = {}) {
  const meta = {
    title: d.title, docNo: d.docNo, rev: d.rev, projectCode: d.project, projectName: d.project,
    preparedBy, reviewedBy: approved ? reviewedBy || 'المشرف الفني' : null, approval: { status: approved ? 'approved' : 'pending' },
    scope: d.title, sources: [], assumptions: [], exclusions: [], limitations: [], requiredActions: approved ? [] : ['اعتماد المشرف الفني قبل أي استخدام'],
  };
  return printableHtml(meta, markdownToSections(d.markdown));
}

export function printHtml(html) {
  const w = window.open('', '_blank', 'noopener,width=900,height=1000');
  if (!w) return false;
  w.document.open(); w.document.write(html); w.document.close();
  setTimeout(() => { try { w.focus(); w.print(); } catch { /* user can print manually */ } }, 400);
  return true;
}
