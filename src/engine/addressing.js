// ─────────────────────────────────────────────────────────────
// Who is the supervisor talking to? In a meeting, if the message names an
// agent (by title, short name or a spoken alias such as "ام اي بي"), only
// that agent answers; otherwise everyone present answers. Pure function.
// ─────────────────────────────────────────────────────────────
import { agents } from '../config/agents.js';

/** Lowercase + strip Arabic diacritics/tatweel and unify letter variants so speech-to-text spelling matches. */
export const norm = (s) => String(s || '')
  .toLowerCase()
  .replace(/[\u064B-\u0652\u0640]/g, '')
  .replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ')
  .replace(/\s+/g, ' ').trim();

// Extra ways people say each role out loud (speech recognition often spells acronyms in Arabic letters).
const ALIASES = {
  chief: ['كبير الفنيين', 'الوكيل الفني الرئيسي'],
  doccontrol: ['مراقب الوثائق', 'مراقبه الوثائق', 'دوكيومنت', 'document control'],
  governance: ['الحوكمه', 'الامتثال', 'حوكمه'],
  arch: ['المعماري', 'المهندس المعماري', 'العماره', 'معماري'],
  struct: ['الانشائي', 'المهندس الانشائي', 'الانشاءات', 'انشائي', 'ستراكشر'],
  mep: ['mep', 'ام اي بي', 'ام ايه بي', 'ميكانيكا', 'الميكانيكا', 'الكهرباء', 'كهرباء', 'الكهربا', 'ميب'],
  bim: ['bim', 'بيم', 'بي اي ام', 'منسق بيم'],
  qs: ['الكميات', 'مهندس الكميات', 'حصر الكميات', 'boq', 'بي او كيو', 'كيو اس'],
  cost: ['التكاليف', 'مراقب التكاليف', 'كوست'],
  planning: ['التخطيط', 'الجدوله', 'بلانينج', 'مهندس التخطيط'],
  contracts: ['العقود', 'مسؤول العقود', 'كونتراكت'],
  procurement: ['المشتريات', 'مسؤول المشتريات', 'التوريد', 'بروكيورمنت'],
  qaqc: ['qa qc', 'qaqc', 'qa', 'qc', 'الجوده', 'مهندس الجوده', 'كيو ايه', 'كيو سي', 'ضمان الجوده', 'مراقبه الجوده'],
};

const needles = Object.fromEntries(agents.map((a) => [
  a.id,
  [...new Set([a.name, a.short, a.title, ...(ALIASES[a.id] || [])].map(norm).filter((n) => n.length >= 3 || /^(qa|qc)$/.test(n)))],
]));

const has = (text, needle) => ` ${text} `.includes(` ${needle} `) || (needle.length >= 4 && text.includes(needle));

/** Agent ids named in the text (anywhere, in the whole team). */
export function mentionedAgents(text) {
  const t = norm(text);
  return agents.filter((a) => needles[a.id].some((n) => has(t, n))).map((a) => a.id);
}
