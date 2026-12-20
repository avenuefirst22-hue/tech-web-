// ─────────────────────────────────────────────────────────────
// FICTIONAL demo data: clients, projects, and a seeded document library.
// Replace with real data (later: loaded from Supabase).
// ─────────────────────────────────────────────────────────────

export const clients = [
  { id: 'c1', name: 'شركة الأفق للتطوير العقاري' },
  { id: 'c2', name: 'مجموعة النخبة للاستثمار' },
];

export const projects = [
  { id: 'p1', clientId: 'c1', code: 'NDA', name: 'برج الندى السكني — القاهرة الجديدة' },
  { id: 'p2', clientId: 'c1', code: 'OAS', name: 'كمبوند الواحة — الشيخ زايد' },
  { id: 'p3', clientId: 'c2', code: 'MHW', name: 'مركز المحور التجاري — العاصمة الإدارية' },
];

export const priorities = [
  { id: 'low', name: 'منخفضة', color: '#6f849d' },
  { id: 'normal', name: 'عادية', color: '#4ea1e6' },
  { id: 'high', name: 'عالية', color: '#f0a93b' },
  { id: 'urgent', name: 'عاجلة', color: '#e5584f' },
];

// Seeded library. `type` is free text used for display/filtering.
export const seedDocuments = [
  { id: 'd1', code: 'NDA-ARC-DWG-0001', rev: 'C', title: 'مخططات الأدوار المتكررة — معماري', type: 'مخطط', project: 'NDA' },
  { id: 'd2', code: 'NDA-STR-DWG-0004', rev: 'B', title: 'تفاصيل البلاطات والأعمدة — إنشائي', type: 'مخطط', project: 'NDA' },
  { id: 'd3', code: 'NDA-MEP-DWG-0011', rev: 'A', title: 'مخططات التكييف والتهوية', type: 'مخطط', project: 'NDA' },
  { id: 'd4', code: 'NDA-SPC-0002', rev: 'B', title: 'المواصفات الفنية — أعمال الخرسانة', type: 'مواصفات', project: 'NDA' },
  { id: 'd5', code: 'OAS-SPC-0007', rev: 'A', title: 'المواصفات الفنية — التشطيبات', type: 'مواصفات', project: 'OAS' },
  { id: 'd6', code: 'OAS-CON-0001', rev: '—', title: 'عقد المقاولة (شروط خاصة)', type: 'عقد', project: 'OAS' },
  { id: 'd7', code: 'MHW-AML-0003', rev: 'A', title: 'قائمة الموردين المعتمدين', type: 'قائمة', project: 'MHW' },
  { id: 'd8', code: 'MHW-SCH-0002', rev: 'D', title: 'البرنامج الزمني الرئيسي', type: 'جدول', project: 'MHW' },
];
