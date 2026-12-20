// ─────────────────────────────────────────────────────────────
// Operations & intelligence dashboard (Phases 5–6). A pure VIEW: every number comes from
// src/platform/* and src/intelligence/* applied to the live engine state. No sample values;
// «—» means "no data" and is never confused with a real zero.
// ─────────────────────────────────────────────────────────────
import React, { useMemo, useState } from 'react';
import '../library.css';
import { useEngineState } from './useEngine.js';
import { engineeringMetrics, aiMetrics, alerts } from '../platform/monitor.js';
import { deriveNotifications, unreadCount } from '../platform/notifications.js';
import { agentScorecards } from '../intelligence/scorecard.js';
import { baselineForecast, reviewCycleObservations } from '../intelligence/predict.js';
import { agentById } from '../engine/layout.js';
import { lifecycleOf, LIFECYCLE_AR } from '../engine/lifecycle.js';

const dash = (v, f = (x) => x) => (v === null || v === undefined ? '—' : f(v));
const pct = (r) => (r.missing ? '—' : `${Math.round(r.value * 100)}% (n=${r.n}${r.sufficient ? '' : '، عينة صغيرة'})`);
const ms = (v) => (v == null ? '—' : v < 1000 ? `${Math.round(v)} مللي ث` : `${(v / 1000).toFixed(1)} ث`);

const Kpi = ({ label, value, hint }) => (
  <div className="ops-kpi"><b>{value}</b><span>{label}</span>{hint && <small>{hint}</small>}</div>
);

export default function OpsDashboard({ onClose, onOpenTask }) {
  const state = useEngineState();
  const [tab, setTab] = useState('overview');
  const [read, setRead] = useState(() => new Set());
  const eng = useMemo(() => engineeringMetrics(state), [state]);
  const ai = useMemo(() => aiMetrics(state), [state]);
  const cards = useMemo(() => agentScorecards(state.tasks), [state.tasks]);
  const notes = useMemo(() => deriveNotifications(state, { readIds: read }), [state, read]);
  const forecast = useMemo(() => baselineForecast(reviewCycleObservations(state.tasks), { label: 'زمن الوصول إلى اعتماد المشرف', unit: 'ثانية' }), [state.tasks]);
  const al = useMemo(() => alerts({ state, health: {} }), [state]); // DB/storage/AI health are unknown (not "down") until those exist
  const tabs = [['overview', 'نظرة عامة'], ['ai', 'الذكاء الاصطناعي'], ['agents', 'بطاقات الوكلاء'], ['notes', `الإشعارات (${unreadCount(notes)})`]];

  return (
    <div className="lib-backdrop" onClick={onClose}>
      <section className="lib-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="المراقبة والذكاء" style={{ height: 'min(760px, 100%)' }}>
        <header className="lib-head">
          <div>
            <h2>المراقبة والذكاء</h2>
            <p>كل رقم هنا محسوب من مهام هذه الجلسة فقط (الحالة في ذاكرة المتصفح). «—» = لا بيانات، وليس صفراً. {state.simulated ? 'الوضع الحالي محاكاة، فمقاييس الذكاء الحقيقي فارغة.' : ''}</p>
          </div>
          <button className="ghost" onClick={onClose} aria-label="إغلاق">✕</button>
        </header>
        <nav className="lib-tools" role="tablist">
          {tabs.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'primary' : 'ghost'} onClick={() => setTab(id)}>{label}</button>)}
        </nav>
        <div className="ops-body">
          {al.length > 0 && <div className="ops-alerts">{al.map((a) => <div key={a.code} className={`lib-chip ${a.severity === 'critical' ? 'bad' : 'warn'}`}>{a.text}</div>)}</div>}

          {tab === 'overview' && (<>
            <div className="ops-grid">
              <Kpi label="مهام مفتوحة" value={eng.open} />
              <Kpi label="بانتظار اعتماد المشرف" value={eng.pendingReviews} />
              <Kpi label="معطّلة" value={eng.blocked} />
              <Kpi label="فاشلة (بانتظار قرار)" value={eng.failed} />
              <Kpi label="طلبات تعديل" value={eng.revisionRequests} />
              <Kpi label="مخرجات صادرة" value={eng.approvedDeliverables} />
              <Kpi label="متأخرة (> 24 ساعة)" value={eng.overdue} />
              <Kpi label="إجمالي المهام" value={eng.total} />
            </div>
            <h3>تنبؤ أساسي: {forecast.label}</h3>
            {forecast.status === 'insufficient-data'
              ? <p className="muted">{forecast.message} <b>لا يُعرض تنبؤ</b> لأن العينة لا تكفي.</p>
              : <p>تقدير (ليس نتيجة مؤكدة): الوسيط {Math.round(forecast.median)} ث، P80 {Math.round(forecast.p80)} ث — n={forecast.n}، الثقة {forecast.confidence}.</p>}
            <h3>المهام</h3>
            {state.tasks.length === 0 ? <p className="muted">لا مهام بعد.</p> : (
              <table className="ops-table"><thead><tr><th>المهمة</th><th>الحالة</th><th>دورة الحياة</th></tr></thead>
                <tbody>{state.tasks.map((t) => <tr key={t.id}><td><button className="link-btn" onClick={() => { onOpenTask?.(t.id); onClose(); }}>{t.id}</button></td><td>{t.status}</td><td>{LIFECYCLE_AR[lifecycleOf(t)]}</td></tr>)}</tbody></table>
            )}
          </>)}

          {tab === 'ai' && (<>
            <div className="ops-grid">
              <Kpi label="تنفيذات حقيقية مكتملة" value={ai.completedExecutions} hint={state.simulated ? 'الوضع محاكاة' : ''} />
              <Kpi label="أخطاء المزوّد" value={ai.apiErrors} />
              <Kpi label="متوسط زمن التنفيذ" value={ms(ai.avgExecutionMs)} />
              <Kpi label="التوكنات (دخل/خرج)" value={ai.tokens ? `${ai.tokens.input} / ${ai.tokens.output}` : '—'} />
              <Kpi label="التكلفة التقديرية" value="—" hint="تحتاج جدول أسعار يُدخله المسؤول؛ لا نخمّنها" />
            </div>
            <h3>الاستخدام حسب المزوّد/النموذج</h3>
            {Object.keys(ai.providerUsage).length === 0 ? <p className="muted">لا استدعاءات حقيقية في هذه الجلسة.</p> : <ul className="bul">{Object.entries(ai.providerUsage).map(([k, n]) => <li key={k} dir="ltr">{k}: {n}</li>)}</ul>}
          </>)}

          {tab === 'agents' && (<>
            <p className="muted">لا ترتيب ولا درجة إجمالية عمداً: كثرة المخرجات لا تُكافأ، والمهام تختلف في صعوبتها فلا تُقارَن التخصصات ببعضها. كل نسبة معها حجم العينة.</p>
            {cards.length === 0 ? <p className="muted">لا بيانات تنفيذ بعد.</p> : (
              <table className="ops-table"><thead><tr><th>الوكيل</th><th>مهام (معلومة)</th><th>فشل</th><th>تعديل</th><th>رفض المشرف</th><th>جودة الأدلة</th><th>زمن متوسط</th></tr></thead>
                <tbody>{cards.map((c) => (
                  <tr key={c.agentId}><td>{agentById[c.agentId]?.name || c.agentId}</td><td>{c.volume.tasks}</td><td>{pct(c.failed)}</td><td>{pct(c.revisionFrequency)}</td><td>{pct(c.supervisorRejectionRate)}</td><td>{pct(c.evidenceQuality)}</td><td>{ms(c.avgExecutionMs.value)}</td></tr>))}</tbody></table>
            )}
          </>)}

          {tab === 'notes' && (<>
            {notes.length === 0 ? <p className="muted">لا إشعارات: لا أحداث حقيقية بعد.</p> : (
              <ul className="ops-notes">{notes.map((n) => (
                <li key={n.id} className={n.read ? 'read' : ''}>
                  <button className="link-btn" onClick={() => { setRead((s) => new Set(s).add(n.id)); onOpenTask?.(n.taskId); onClose(); }}>{n.text}</button>
                  <small className="muted"> {new Date(n.at).toLocaleString('ar-EG-u-nu-latn')}</small>
                </li>))}</ul>
            )}
            <p className="muted small">الإشعارات مشتقة من حالة المهام الحقيقية ولا تُحفظ بعد إعادة التحميل.</p>
          </>)}
        </div>
      </section>
    </div>
  );
}
