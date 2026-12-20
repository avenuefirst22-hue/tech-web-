// ─────────────────────────────────────────────────────────────
// Canned (but plausible) content for the SimulatedExecutor. FICTIONAL.
// Each builder returns { lines:[{who, text}], summary, output }.
//   who: an agent id, or 'primary' / 'chief' shortcuts resolved by the executor.
// Service-specific content is keyed by service id; anything missing falls
// back to generic text, so new services in services.js work immediately.
// ─────────────────────────────────────────────────────────────

import { agents } from '../../config/agents.js';
import { capabilities } from '../../agents/capabilities.js';

const agentName = Object.fromEntries(agents.map((a) => [a.id, a.short]));
const ROLE = { primary: 'رئيسي', supporting: 'داعم', consulted: 'مستشار (ذُكر في الطلب)' };

const clip = (s, n = 140) => (s && s.length > n ? s.slice(0, n) + '…' : s || '—');

const findings = {
  'drawing-review': [
    ['A-01', 'عالية', 'عدم تطابق منسوب الأرضية النهائية بين المخطط المعماري والإنشائي في الدور المتكرر (فرق ≈ 50 مم).', 'توحيد المناسيب وإعادة إصدار اللوحتين.'],
    ['S-02', 'عالية', 'تفاصيل تسليح الكمرات الساقطة عند فتحات المصاعد غير موضحة.', 'إضافة تفصيلة تسليح وقطاع عرضي.'],
    ['M-03', 'متوسطة', 'مسار مواسير التكييف الرئيسية يتقاطع مع كمرة ساقطة عند المحور C-4.', 'نقل المسار أو توفير فتحة معتمدة في الكمرة.'],
    ['A-04', 'منخفضة', 'ترقيم الغرف في جدول التشطيبات لا يطابق المخطط.', 'تصحيح الجدول.'],
  ],
  'material-submittal': [
    ['M-01', 'عالية', 'شهادة الاختبار المرفقة لا تغطي رقم التشغيلة (Batch) المقترح للتوريد.', 'طلب شهادة اختبار للتشغيلة الفعلية.'],
    ['M-02', 'متوسطة', 'مدة التوريد المعلنة (6 أسابيع) أطول من المسموح في الجدول الزمني (4 أسابيع).', 'مراجعة الجدول أو اقتراح مورد بديل.'],
    ['M-03', 'منخفضة', 'بيان المواصفات الفنية للمورد غير مختوم بختم الشركة.', 'استكمال الختم والتوقيع.'],
  ],
};

const table = (rows) =>
  ['| الرمز | الأهمية | الملاحظة | الإجراء المطلوب |', '|---|---|---|---|', ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');

export const content = {
  intake: ({ task, client, project, service, priority }) => ({
    lines: [{ who: 'chief', text: `طلب جديد من ${client.name} — ${service.short} (${project.code})` }],
    summary: `تسجيل الطلب ${task.id} بأولوية «${priority.name}»`,
    output: [
      `- العميل: ${client.name}`,
      `- المشروع: ${project.name}`,
      `- الخدمة: ${service.name}`,
      `- الأولوية: ${priority.name}`,
      `- وصف الطلب: ${clip(task.request.description)}`,
      `- المرفقات: ${task.request.documents.length ? task.request.documents.join('، ') : 'لا توجد'}`,
    ].join('\n'),
  }),

  // The Chief's plan (src/engine/orchestrator.js) is part of the scope output.
  scope: ({ service, task }) => {
    const plan = task.plan;
    return {
      lines: [{ who: 'chief', text: 'جارٍ تحديد النطاق وربطه بمعايير القبول…' }],
      summary: 'اعتماد النطاق وخطة الإسناد وربطهما بمعايير القبول',
      output: [
        `**النطاق:** ${service.name}.`,
        '',
        '**معايير القبول:**',
        ...service.acceptance.map((a) => `- ${a}`),
        ...(plan ? [
          '',
          '**خطة الإسناد (الوكيل الرئيسي):**',
          ...plan.disciplines.map((d) => `- ${agentName[d.agentId] || d.agentId} — ${ROLE[d.role]}: ${capabilities[d.capability] || d.capability}`),
          ...(plan.missingInformation.length ? ['', '**معلومات ناقصة مرصودة:**', ...plan.missingInformation.map((m) => `- ${m}`)] : []),
        ] : []),
      ].join('\n'),
    };
  },

  retrieval: ({ documents, project, task }) => {
    const mine = documents.filter((d) => d.project === project.code).slice(0, 4);
    const attached = task.request.documents.map((n) => ({ code: '—', rev: '—', title: n, type: 'مرفق الطلب' }));
    const all = [...attached, ...mine];
    return {
      lines: [{ who: 'doccontrol', text: all.length ? `تم تحديد ${all.length} وثيقة ذات صلة` : 'لا وثائق سابقة للمشروع في المكتبة' }],
      summary: all.length ? `استرجاع ${all.length} وثيقة مرجعية` : 'لا توجد وثائق مرجعية في المكتبة',
      output: all.length
        ? ['| الرقم | المراجعة | العنوان | النوع |', '|---|---|---|---|', ...all.map((d) => `| ${d.code} | ${d.rev} | ${d.title} | ${d.type} |`)].join('\n')
        : 'لم يتم العثور على وثائق سابقة للمشروع؛ يعتمد التنفيذ على مرفقات الطلب فقط.',
    };
  },

  governance: ({ task }) => ({
    lines: [{ who: 'governance', text: 'فحص اكتمال المرفقات والصلاحيات قبل التنفيذ' }],
    summary: 'اجتياز بوابة الحوكمة',
    output: [
      '- ✓ الطلب مطابق لنطاق الخدمة المتعاقد عليها',
      task.request.documents.length ? '- ✓ المرفقات الأساسية مستلمة' : '- ⚠ لا توجد مرفقات؛ سيتم الاعتماد على مكتبة المشروع',
      '- ✓ لا تعارض مصالح أو قيود توزيع على الوثائق',
    ].join('\n'),
  }),

  assignment: ({ primary, supporting, service }) => ({
    lines: [{ who: 'chief', text: `إسناد ${service.short} إلى ${primary.name} بمشاركة ${supporting.map((s) => s.name).join('، ')}` }],
    summary: `إسناد المهمة إلى ${primary.name}`,
    output: `- المسؤول الرئيسي: ${primary.name}\n- المشاركون: ${supporting.map((s) => s.name).join('، ')}`,
  }),

  execution: ({ service, primary, task }) => {
    const rows = findings[service.id] || [['G-01', 'متوسطة', 'ملاحظة عامة (نص تجريبي).', 'مراجعة وتصحيح.']];
    return {
      lines: [
        { who: 'primary', text: 'بدأت الفحص التفصيلي للمرفقات…' },
        { who: 'primary', text: `تم رصد ${rows.length} ملاحظات حتى الآن` },
      ],
      summary: `${primary.name}: ${rows.length} ملاحظات أولية`,
      output: `**الملاحظات الأولية (${rows.length}):**\n\n${table(rows)}\n\n_الطلب: ${clip(task.request.description, 100)}_`,
    };
  },

  collaboration: ({ service, supporting, primary }) => {
    const bank = {
      'drawing-review': {
        struct: 'راجعت الأعمدة والكمرات — تفصيلة التسليح عند فتحة المصعد تحتاج توضيحاً.',
        mep: 'مسار التكييف يتعارض مع كمرة ساقطة — أقترح نقله 40 سم شمالاً.',
        bim: 'النموذج الموحد يُظهر 3 تعارضات؛ سأرفع تقرير التنسيق.',
      },
      'material-submittal': {
        qaqc: 'الشهادة لا تغطي التشغيلة المقترحة — يلزم طلب شهادة بديلة.',
        procurement: 'المورد ضمن القائمة المعتمدة لكن مدة التوريد 6 أسابيع.',
        arch: 'لا أثر معماري على المادة المقترحة.',
      },
    }[service.id] || {};
    const lines = supporting.map((a) => ({ who: a.id, text: bank[a.id] || `${a.title}: لا ملاحظات جوهرية من جهتي.` }));
    lines.push({ who: 'primary', text: 'شكراً — سأدرج هذه النقاط في التقرير.' });
    // Fictional agent-to-agent requests; the engine's broker validates and logs them.
    const requestBank = {
      'drawing-review': [
        { from: 'arch', to: 'struct', kind: 'info', question: 'هل منسوب الأرضية النهائية في الدور المتكرر معتمد إنشائياً؟', reason: 'فرق منسوب بين اللوحتين (بيانات تجريبية)' },
        { from: 'mep', to: 'bim', kind: 'conflict', question: 'مسار التكييف الرئيسي يتقاطع مع كمرة ساقطة عند المحور C-4 — من يعالج التعارض؟', reason: 'تعارض مسار مع عنصر إنشائي (بيانات تجريبية)' },
      ],
      'material-submittal': [
        { from: 'struct', to: 'qaqc', kind: 'clarification', question: 'ما صيغة شهادة الاختبار المقبولة لهذه التشغيلة؟', reason: 'الشهادة لا تغطي التشغيلة المقترحة (بيانات تجريبية)' },
        { from: 'procurement', to: 'struct', kind: 'info', question: 'هل تقبل مدة توريد 6 أسابيع إنشائياً؟', reason: 'مدة التوريد أطول من المخطط (بيانات تجريبية)' },
      ],
    }[service.id] || [];
    return {
      lines,
      requests: requestBank,
      summary: `اجتماع تنسيق: ${supporting.length} تخصصات + ${primary.name}`,
      output: lines.slice(0, -1).map((l, i) => `- **${supporting[i].name}:** ${l.text}`).join('\n'),
    };
  },

  review: ({ service, task }) => {
    const rows = findings[service.id] || [];
    const major = rows.filter((r) => r[1] === 'عالية').length;
    return {
      lines: [{ who: 'qaqc', text: `المراجعة الفنية: ${rows.length} ملاحظات، منها ${major} جوهرية` }],
      summary: `المراجعة الفنية: ${rows.length} ملاحظات (${major} جوهرية)`,
      output: `راجع قسم الجودة المخرج مقابل معايير القبول. الملاحظات المفتوحة: ${rows.length}، الجوهرية: ${major}.\n\n_المهمة ${task.id}_`,
    };
  },

  revision: ({ task, supervisorNote }) => {
    const first = task.revisionCount === 0;
    return {
      lines: [{ who: 'primary', text: first ? 'معالجة ملاحظات المراجعة الفنية' : `معالجة ملاحظة المشرف: «${clip(supervisorNote, 60)}»` }],
      summary: first ? 'معالجة جميع ملاحظات المراجعة الفنية' : 'معالجة ملاحظة المشرف الفني',
      output: first
        ? '**المعالجة:** تمت معالجة جميع الملاحظات المفتوحة وتحديث المخرج.'
        : `**ملاحظة المشرف الفني:** «${supervisorNote || '—'}»\n\n**المعالجة:** تم تعديل المخرج وفق الملاحظة وتحديث رمز المراجعة.`,
    };
  },

  compliance: ({ service }) => ({
    lines: [{ who: 'governance', text: 'فحص المطابقة للمراجع المعيارية والعقد' }],
    summary: 'اجتياز فحص الامتثال',
    output: [...service.standards.map((s) => `- ✓ مطابق لـ ${s}`), '- ✓ جميع معايير القبول مستوفاة'].join('\n'),
  }),

  issuance: ({ docInfo }) => ({
    lines: [{ who: 'doccontrol', text: `إصدار ${docInfo.docNo} Rev ${docInfo.rev}` }],
    summary: `إصدار ${docInfo.docNo} Rev ${docInfo.rev}`,
    output: `الرقم: ${docInfo.docNo} — المراجعة: Rev ${docInfo.rev}`,
  }),
};
