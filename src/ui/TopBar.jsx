import React from 'react';
import { brand } from '../config/brand.js';
import { engine } from '../engine/index.js';
import { t } from '../i18n/ar.js';
import { supabase, signOut } from '../lib/supabase.js';

export function LogoMark() {
  return (
    <svg viewBox="0 0 32 32" width="34" height="34" aria-hidden>
      <rect width="32" height="32" rx="8" fill={brand.colors.navy2} stroke={brand.colors.gold} strokeWidth="1.2" />
      <path d="M8 24V11l8-4.5 8 4.5v13h-4.6v-7h-6.8v7z" fill={brand.colors.gold} />
    </svg>
  );
}

export default function TopBar({ state, onNew, onMeeting, onLibrary, onOps, onResetView }) {
  return (
    <header className="topbar">
      <div className="brand">
        <LogoMark />
        <div>
          <b>{brand.company}</b>
          <span>{brand.product} · {brand.tagline}</span>
        </div>
      </div>

      {state.simulated ? (
        <div className="sim-badge" title="الوكلاء والمخرجات في هذا العرض محاكاة بيانات خيالية">
          <i /> <span dir="ltr">DEMO · SIMULATED</span> <small>{t.simBadge}</small>
        </div>
      ) : (
        <div className="sim-badge live" title={`المراحل التحليلية تعمل على نماذج حقيقية عبر الخادم (${(state.liveProviders || []).join(' + ')})؛ المراحل الإدارية بنص جاهز، وأي مرحلة تفشل تُستبدل بنص محاكى موسوم بوضوح`}>
          <i /> <span dir="ltr">LIVE · {state.liveLabel || 'AI AGENT'}</span> <small dir="ltr">{(state.liveProviders || []).join(' + ')}</small>
        </div>
      )}

      <div className="top-actions">
        <button className="ghost" onClick={onResetView} title="إعادة ضبط الكاميرا">⌖ الكاميرا</button>
        <div className="seg" role="group" aria-label="سرعة المحاكاة">
          <span className="seg-label">السرعة</span>
          {[1, 2, 4].map((s) => (
            <button key={s} className={state.speed === s ? 'on' : ''} onClick={() => engine.setSpeed(s)}><span dir="ltr">{s}×</span></button>
          ))}
        </div>
        <button className={state.meeting ? 'on' : 'ghost'} onClick={onMeeting}>👥 {state.meeting ? 'الاجتماع الجاري' : 'اجتماع'}</button>
        <button className="ghost" onClick={onOps} title="مقاييس حقيقية من حالة المهام: مفتوحة، معطّلة، تنفيذات الذكاء، بطاقات الوكلاء، الإشعارات">📊 المراقبة</button>
        <button className="ghost" onClick={onLibrary} title="مكتبة الوثائق الذكية: رفع، قراءة، بحث، مراجعات">📚 المكتبة</button>
        <button className="primary" onClick={() => onNew()}>＋ طلب جديد</button>
        {supabase && <button className="ghost" onClick={signOut} title="تسجيل الخروج">خروج</button>}
      </div>
    </header>
  );
}
