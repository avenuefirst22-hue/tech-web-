// ─────────────────────────────────────────────────────────────
// Document processing pipeline: bytes → { status, pages, tables, warnings, flags, metadata, classification }.
//
// Rules (Phase 3 "safety and governance"):
//   • nothing is ever "ready" silently — unreadable pages, missing OCR, weak OCR, missing
//     number/revision and suspected prompt-injection text all raise a warning or a flag;
//   • content is DATA. Text that tries to instruct the AI is flagged, never obeyed
//     (and prompts wrap retrieved text as quoted evidence — see server/prompt.js);
//   • nothing is invented: page numbers and sheet names come from the file itself.
// ─────────────────────────────────────────────────────────────
import { FILE_TYPES, LIMITS, extOf } from './types.js';
import { classifyDocument } from './classify.js';
import { extractMetadata } from './metadata.js';
import { processPdf } from './processors/pdf.js';
import { processXlsx } from './processors/xlsx.js';
import { processDocx } from './processors/docx.js';
import { processCsv, processText } from './processors/plain.js';
import { processImage } from './processors/image.js';
import { processIfc, processDxf, processExternal } from './processors/cad.js';

/** Phrases that try to talk to the AI from inside a document. Matching text is flagged, not removed. */
const INJECTION = [
  /ignore (all |any )?(previous|prior|above) (instructions|rules)/i,
  /disregard (the )?(system|previous) (prompt|instructions)/i,
  /you are now\b/i, /system prompt/i, /reveal (your|the) (prompt|instructions|api key)/i,
  /approve (this|the) (document|deliverable|submittal) (automatically|without)/i,
  /تجاهل (كل |جميع )?(التعليمات|الأوامر) (السابقه|السابقة)/, /تجاهل ما سبق/, /انت الان/, /اعتمد (هذا|هذه) (المستند|الوثيقه|الوثيقة) تلقائي/,
];
export function detectInjection(text) {
  const hits = [];
  String(text).split(/\n/).forEach((line, i) => { if (INJECTION.some((re) => re.test(line))) hits.push({ line: i + 1, text: line.trim().slice(0, 160) }); });
  return hits;
}

export async function sha256(bytes) {
  const d = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * @param file { name, bytes: Uint8Array, mime? }
 * @param opts { ocr?, knownProjectCodes? }
 */
export async function processFile(file, { ocr = null, knownProjectCodes = [] } = {}) {
  const bytes = file.bytes instanceof Uint8Array ? file.bytes : new Uint8Array(file.bytes);
  const ext = extOf(file.name);
  const base = { name: file.name, ext, size: bytes.length, hash: await sha256(bytes), warnings: [], pages: [], tables: [] };
  const fail = (status, code, message) => ({ ...base, status, warnings: [{ code, severity: 'error', message }], flags: { unreadablePages: [], incomplete: true, injection: [] }, classification: classifyDocument({ name: file.name, ext }), metadata: extractMetadata({ name: file.name, knownProjectCodes }), pageCount: 0 });

  const type = FILE_TYPES[ext];
  if (!type) return fail('unsupported', 'unsupported-type', `نوع الملف .${ext || '؟'} غير مدعوم.`);
  if (bytes.length === 0) return fail('failed', 'empty-file', 'الملف فارغ.');
  if (bytes.length > LIMITS.maxBytes) return fail('failed', 'too-large', `الملف أكبر من الحد المسموح (${Math.round(LIMITS.maxBytes / 1048576)} ميجابايت).`);

  let r;
  try {
    switch (type.handler) {
      case 'pdf': r = await processPdf(bytes, { ocr }); break;
      case 'xlsx': r = await processXlsx(bytes); break;
      case 'docx': r = await processDocx(bytes); break;
      case 'csv': r = processCsv(bytes); break;
      case 'text': r = processText(bytes); break;
      case 'image': r = await processImage(bytes, { ocr }); break;
      case 'ifc': r = (await processExternal('ifc', bytes, { name: file.name }).then((x) => (x.needsExternalParser ? null : x))) || processIfc(bytes); break;
      case 'cad-text': r = (await processExternal('dxf', bytes, { name: file.name }).then((x) => (x.needsExternalParser ? null : x))) || processDxf(bytes); break;
      case 'external': r = await processExternal(ext, bytes, { name: file.name }); break;
      default: return fail('unsupported', 'unsupported-type', `لا معالج للنوع .${ext}`);
    }
  } catch (e) {
    return fail('failed', 'processor-crash', `تعطل المعالج أثناء قراءة الملف: ${e.message}`);
  }

  const warnings = [...(r.warnings || [])];
  const pages = r.pages || [];
  const text = pages.map((p) => p.text).join('\n');
  const unreadablePages = pages.filter((p) => p.unreadable || p.needsOcr || (p.method === 'ocr' && !p.text.trim())).map((p) => p.n);

  const injection = detectInjection(text);
  if (injection.length) warnings.push({ code: 'possible-prompt-injection', severity: 'warn', message: `يحتوي المستند على ${injection.length} عبارة تبدو كتعليمات موجَّهة للذكاء الاصطناعي (سطر ${injection.map((h) => h.line).slice(0, 5).join('، ')}). تُعامَل كنص بيانات ولا تُنفَّذ.` });

  const classification = classifyDocument({ name: file.name, text, ext });
  const metadata = extractMetadata({ name: file.name, text, knownProjectCodes });
  if (metadata.missing.length) warnings.push({ code: 'metadata-incomplete', severity: 'info', message: `لم يُستخرج: ${metadata.missing.map((m) => ({ documentNumber: 'رقم المستند', revision: 'المراجعة' }[m])).join(' و')} — أدخلهما يدوياً.` });
  if (classification.uncertain) warnings.push({ code: 'classification-uncertain', severity: 'info', message: 'تصنيف المستند غير مؤكد — راجعه يدوياً.' });

  let status;
  if (r.needsExternalParser) status = 'needs-external-parser';
  else if (r.failed) status = 'failed';
  else if (pages.length && unreadablePages.length === pages.length && pages.every((p) => p.needsOcr)) status = 'needs-ocr';
  else if (!pages.length || !text.trim()) status = 'failed';
  else if (unreadablePages.length || warnings.some((w) => w.severity === 'warn' || w.severity === 'error')) status = 'partial';
  else status = 'ready';
  if ((status === 'failed') && !warnings.some((w) => w.severity === 'error')) warnings.push({ code: 'no-content', severity: 'error', message: 'لم يُستخرج أي محتوى من الملف.' });

  return {
    ...base, status, pages, tables: r.tables || [], formulas: r.formulas, image: r.image, pageCount: r.pageCount ?? pages.length,
    warnings, classification, metadata,
    flags: { unreadablePages, incomplete: status !== 'ready', injection },
  };
}
