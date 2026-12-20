// ─────────────────────────────────────────────────────────────
// Rule-based document classification (type + discipline). Deterministic and
// explainable: every result lists the evidence that triggered it. When the
// signals are weak the result says so (low confidence, type 'other') instead
// of guessing. An LLM classifier can replace this behind the same signature.
// ─────────────────────────────────────────────────────────────
import { normalize } from './types.js';

// weight: how strongly a hit indicates the class. Name hits count 2× (a file name is deliberate).
const TYPE_RULES = {
  drawing: ['drawing', 'dwg', 'plan', 'elevation', 'section', 'detail', 'layout', 'مخطط', 'مسقط', 'واجهه', 'قطاع', 'تفاصيل', 'لوحه'],
  specification: ['specification', 'spec', 'مواصفات', 'مواصفه', 'division', 'section 0', 'scope of work'],
  boq: ['boq', 'bill of quantities', 'bill of quantity', 'جدول كميات', 'حصر كميات', 'بنود', 'unit rate', 'سعر الوحده', 'item no', 'qty'],
  report: ['report', 'تقرير', 'inspection report', 'method statement', 'findings'],
  submittal: ['submittal', 'material approval', 'اعتماد مواد', 'طلب اعتماد', 'data sheet', 'datasheet', 'catalog', 'كتالوج', 'mix design'],
  contract: ['contract', 'agreement', 'عقد', 'clause', 'بند', 'conditions of contract', 'شروط', 'fidic', 'variation order', 'أمر تغيير'],
  rfi: ['rfi', 'request for information', 'طلب استيضاح', 'استفسار', 'clarification'],
  schedule: ['schedule', 'programme', 'program', 'gantt', 'برنامج زمني', 'جدول زمني', 'baseline', 'critical path', 'activity id', 'predecessor'],
  calculation: ['calculation', 'calc note', 'مذكره حسابيه', 'حسابات', 'design basis'],
  transmittal: ['transmittal', 'خطاب احاله', 'احاله', 'document transmittal'],
  correspondence: ['letter', 'memo', 'email', 'خطاب', 'مذكره', 'مراسله'],
};

const DISCIPLINE_RULES = {
  architectural: ['architectural', 'architecture', 'معماري', 'معماريه', 'finishes', 'تشطيبات', 'door', 'window', 'باب', 'شباك', 'room schedule', 'floor plan'],
  structural: ['structural', 'structure', 'انشائي', 'انشائيه', 'concrete', 'خرسانه', 'rebar', 'reinforcement', 'حديد التسليح', 'foundation', 'اساسات', 'slab', 'بلاطه', 'column', 'عمود', 'beam', 'كمره'],
  mep: ['mep', 'hvac', 'plumbing', 'electrical', 'mechanical', 'fire fighting', 'تكييف', 'كهرباء', 'ميكانيكا', 'سباكه', 'مكافحه الحريق', 'chiller', 'cable', 'duct', 'panel board'],
  bim: ['bim', 'clash', 'ifc', 'revit', 'navisworks', 'تعارض', 'نموذج'],
  quantities: ['boq', 'quantity', 'quantities', 'takeoff', 'take-off', 'كميات', 'حصر', 'measurement'],
  cost: ['cost', 'budget', 'تكلفه', 'تكاليف', 'ميزانيه', 'rate', 'سعر', 'variance', 'cash flow'],
  planning: ['schedule', 'programme', 'برنامج زمني', 'جدول زمني', 'gantt', 'activity', 'نشاط', 'milestone', 'critical path'],
  contracts: ['contract', 'عقد', 'clause', 'fidic', 'variation', 'claim', 'مطالبه', 'agreement'],
  procurement: ['procurement', 'supplier', 'vendor', 'quotation', 'مورد', 'مشتريات', 'عرض سعر', 'tender', 'مناقصه', 'purchase order'],
  qaqc: ['inspection', 'ncr', 'non-conformance', 'quality', 'itp', 'checklist', 'فحص', 'جوده', 'عدم مطابقه'],
  governance: ['approval', 'compliance', 'standard', 'code', 'permit', 'كود', 'اعتماد', 'ترخيص', 'امتثال'],
  documents: ['transmittal', 'register', 'سجل', 'احاله'],
};

function score(rules, nameN, textN) {
  const out = {};
  for (const [id, words] of Object.entries(rules)) {
    let s = 0; const ev = [];
    for (const w of words) {
      const wn = normalize(w);
      if (nameN.includes(wn)) { s += 2; ev.push(`اسم الملف: «${w}»`); }
      if (textN && textN.includes(wn)) { s += 1; ev.push(`النص: «${w}»`); }
    }
    if (s) out[id] = { score: s, evidence: ev.slice(0, 6) };
  }
  return out;
}

function best(map) {
  const sorted = Object.entries(map).sort((a, b) => b[1].score - a[1].score);
  if (!sorted.length) return null;
  const [id, top] = sorted[0];
  const second = sorted[1]?.[1].score || 0;
  // confidence grows with the winning score and with the margin over the runner-up
  const confidence = Math.max(0.2, Math.min(0.95, (top.score / (top.score + 3)) * (top.score > second ? 1 : 0.6)));
  return { id, score: top.score, confidence: +confidence.toFixed(2), evidence: top.evidence };
}

/**
 * @param {{ name: string, text?: string, ext?: string }} input   (text = extracted text, may be empty)
 * @returns {{ docType, discipline, confidence, evidence, uncertain }}
 */
export function classifyDocument({ name = '', text = '', ext = '' }) {
  const nameN = normalize(name);
  const textN = normalize(String(text).slice(0, 20000));
  if (['png', 'jpg', 'jpeg'].includes(ext) && !textN) {
    return { docType: 'image', discipline: 'general', confidence: 0.3, evidence: ['صورة بلا نص مقروء'], uncertain: true };
  }
  const t = best(score(TYPE_RULES, nameN, textN));
  const d = best(score(DISCIPLINE_RULES, nameN, textN));
  const docType = t && t.confidence >= 0.4 ? t.id : 'other';
  const discipline = d && d.confidence >= 0.4 ? d.id : 'general';
  const confidence = Math.min(t?.confidence ?? 0.2, d?.confidence ?? 0.2) || 0.2;
  return {
    docType, discipline,
    confidence: +Math.max(confidence, Math.min(t?.confidence ?? 0, d?.confidence ?? 0)).toFixed(2),
    typeConfidence: t?.confidence ?? 0, disciplineConfidence: d?.confidence ?? 0,
    evidence: [...(t?.evidence || []).map((e) => `نوع: ${e}`), ...(d?.evidence || []).map((e) => `تخصص: ${e}`)],
    uncertain: docType === 'other' || discipline === 'general',
  };
}
