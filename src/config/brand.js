// ─────────────────────────────────────────────────────────────
// Brand & identity. PLACEHOLDER palette for "The First" (real estate).
// Replace the hex values / names with the official brand kit.
// Colors are exported to CSS custom properties at startup (see main.jsx),
// and read by the 3D scene, so one edit re-skins the whole app.
// ─────────────────────────────────────────────────────────────

export const brand = {
  company: 'ذا فيرست',
  companyLatin: 'The First',
  product: 'المكتب الفني الذكي',
  tagline: 'للتطوير العقاري',
  supervisor: { name: 'المشرف الفني', role: 'الموافقة النهائية' },

  colors: {
    ink: '#0b1626',        // deepest background
    navy: '#0f2038',       // panels
    navy2: '#16304f',      // raised panels
    line: '#27415f',       // borders
    gold: '#c9a24b',       // primary accent
    goldSoft: '#e6c981',
    sand: '#efe6d2',       // light text on dark / floor tone
    text: '#e8edf4',
    muted: '#8fa3bb',
    ok: '#4cc38a',
    warn: '#f0a93b',
    danger: '#e5584f',
    info: '#4ea1e6',
    violet: '#9b8cf0',
  },

  // Agent status → color (used by 3D rings, dots, badges)
  status: {
    idle: '#6f849d',
    working: '#4ea1e6',
    collaborating: '#9b8cf0',
    reviewing: '#f0a93b',
    waiting: '#e5584f',
    done: '#4cc38a',
  },
};
