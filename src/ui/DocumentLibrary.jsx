// ─────────────────────────────────────────────────────────────
// Document library (Phase 3). Pure view over src/documents/library.js — no business logic here:
// processing, classification, permissions and retrieval all live in src/documents/.
// ─────────────────────────────────────────────────────────────
import React, { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import '../library.css';
import { library } from '../documents/library.js';
import { projects } from '../config/demo.js';
import { agents } from '../config/agents.js';
import { DISCIPLINES, DOC_TYPES, STATUS, APPROVAL, FILE_TYPES, docTypeById, disciplineById } from '../documents/types.js';
import { userPrincipal, agentPrincipal } from '../documents/permissions.js';

const APPROVAL_AR = { approved: 'معتمد', draft: 'مسودة', 'for-review': 'قيد المراجعة', superseded: 'مستبدل', unknown: 'غير معروف' };
const STATUS_TONE = { ready: 'ok', partial: 'warn', 'needs-ocr': 'warn', 'needs-external-parser': 'bad', unsupported: 'bad', failed: 'bad', queued: 'mute', processing: 'mute' };
const ACCEPT = Object.keys(FILE_TYPES).map((e) => `.${e}`).join(',');
const SUPPORT_AR = { full: 'مدعوم', partial: 'جزئي', 'extension-point': 'محلل خارجي' };

const Chip = ({ tone = 'mute', children, title }) => <span className={`lib-chip ${tone}`} title={title}>{children}</span>;

export default function DocumentLibrary({ onClose, toast }) {
  const snap = useSyncExternalStore(library.subscribe, library.getSnapshot);
  const [projectId, setProjectId] = useState(projects[0].id);
  const [q, setQ] = useState('');
  const [fDisc, setFDisc] = useState('');
  const [fType, setFType] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [sel, setSel] = useState(null);
  const [up, setUp] = useState({ approvalStatus: 'unknown', discipline: '', docType: '' });
  const [showTypes, setShowTypes] = useState(false);
  const fileRef = useRef(null);

  const docs = useMemo(() => snap.docs.filter((d) => !d.archived && d.projectId === projectId
    && (!fDisc || d.discipline === fDisc) && (!fType || d.docType === fType) && (!fStatus || d.status === fStatus)
    && (!q || library.store.list({ projectId, query: q }).some((x) => x.id === d.id))), [snap, projectId, q, fDisc, fType, fStatus]);
  const health = useMemo(() => library.store.health(projectId), [snap, projectId]); // eslint-disable-line react-hooks/exhaustive-deps
  const doc = sel ? snap.docs.find((d) => d.id === sel) : null;

  const onFiles = (files) => {
    if (!files?.length) return;
    const meta = { projectId, actor: 'المشرف الفني', source: 'رفع يدوي', approvalStatus: up.approvalStatus, ...(up.discipline ? { discipline: up.discipline } : {}), ...(up.docType ? { docType: up.docType } : {}) };
    library.upload(files, meta).then(() => toast?.(`اكتملت معالجة ${files.length} ملف`));
  };

  return (
    <div className="lib-backdrop" onClick={onClose}>
      <section className="lib-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="مكتبة الوثائق">
        <header className="lib-head">
          <div>
            <h2>مكتبة الوثائق الذكية</h2>
            <p>استخراج نصوص وجداول، تصنيف، مراجعات، وصلاحيات لكل وكيل. <b>التخزين في ذاكرة هذه الجلسة فقط</b> — تُفقد الملفات عند إعادة تحميل الصفحة حتى يُفعَّل التخزين الخاص (المرحلة 5).</p>
          </div>
          <button className="ghost" onClick={onClose} aria-label="إغلاق">✕</button>
        </header>

        <div className="lib-tools">
          <select value={projectId} onChange={(e) => { setProjectId(e.target.value); setSel(null); }} aria-label="المشروع">
            {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
          </select>
          <input placeholder="بحث بالاسم/الرقم…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select value={fDisc} onChange={(e) => setFDisc(e.target.value)}><option value="">كل التخصصات</option>{DISCIPLINES.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          <select value={fType} onChange={(e) => setFType(e.target.value)}><option value="">كل الأنواع</option>{DOC_TYPES.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          <select value={fStatus} onChange={(e) => setFStatus(e.target.value)}><option value="">كل الحالات</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>

        <div className="lib-upload">
          <div className="lib-drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onFiles(e.dataTransfer.files); }}>
            <button className="primary" onClick={() => fileRef.current?.click()}>⬆ رفع مستندات</button>
            <input ref={fileRef} type="file" multiple accept={ACCEPT} hidden onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} />
            <span>أو اسحب الملفات هنا · حتى 50 ميجابايت للملف</span>
            <button className="linkish" onClick={() => setShowTypes((v) => !v)}>الأنواع المدعومة</button>
          </div>
          <div className="lib-defaults">
            <label>حالة الاعتماد عند الرفع
              <select value={up.approvalStatus} onChange={(e) => setUp({ ...up, approvalStatus: e.target.value })}>{APPROVAL.map((a) => <option key={a} value={a}>{APPROVAL_AR[a]}</option>)}</select>
            </label>
            <label>التخصص (اختياري — وإلا يُصنَّف آلياً)
              <select value={up.discipline} onChange={(e) => setUp({ ...up, discipline: e.target.value })}><option value="">تلقائي</option>{DISCIPLINES.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
            </label>
            <label>النوع (اختياري)
              <select value={up.docType} onChange={(e) => setUp({ ...up, docType: e.target.value })}><option value="">تلقائي</option>{DOC_TYPES.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
            </label>
          </div>
          {showTypes && (
            <table className="lib-types"><tbody>{Object.entries(FILE_TYPES).map(([ext, t]) => (
              <tr key={ext}><td dir="ltr">.{ext}</td><td>{t.name}</td><td><Chip tone={t.support === 'full' ? 'ok' : t.support === 'partial' ? 'warn' : 'bad'}>{SUPPORT_AR[t.support]}</Chip></td><td>{t.note || ''}</td></tr>
            ))}</tbody></table>
          )}
          {snap.jobs.length > 0 && (
            <ul className="lib-jobs">{snap.jobs.slice(-6).map((j) => (
              <li key={j.id} className={j.status}>
                <span dir="ltr">{j.name}</span>
                <b>{{ queued: 'في الانتظار', processing: 'جارٍ المعالجة…', done: 'تمت', rejected: 'مرفوض', failed: 'فشل' }[j.status]}</b>
                {j.message && <small>{j.status === 'done' ? STATUS[j.message] : j.message}</small>}
                {j.status !== 'processing' && j.status !== 'queued' && <button className="linkish" onClick={() => library.dismissJob(j.id)}>إخفاء</button>}
              </li>))}</ul>
          )}
        </div>

        {(health.conflicts.length > 0 || health.issues.filter((i) => i.severity !== 'info').length > 0) && (
          <div className="lib-health" role="status">
            <b>تنبيهات المكتبة</b>
            <ul>{[...health.conflicts, ...health.issues.filter((i) => i.severity !== 'info')].slice(0, 6).map((x, i) => <li key={i} className={x.severity}>{x.message}</li>)}</ul>
          </div>
        )}

        <div className="lib-body">
          <div className="lib-list">
            {docs.length === 0 ? <p className="empty">لا مستندات في هذا المشروع بعد. ارفع ملفاً لبدء المعالجة.</p> : (
              <table>
                <thead><tr><th>المستند</th><th>الرقم / المراجعة</th><th>التخصص</th><th>الاعتماد</th><th>القراءة</th></tr></thead>
                <tbody>{docs.map((d) => (
                  <tr key={d.id} className={sel === d.id ? 'on' : ''} onClick={() => setSel(d.id)}>
                    <td><b>{d.title}</b><small>{docTypeById[d.docType]?.name} · {d.pageCount} {d.pages[0]?.method === 'sheet' ? 'ورقة' : 'صفحة/قسم'}</small></td>
                    <td dir="ltr">{d.documentNumber || '—'} {d.revision ? `Rev ${d.revision}` : ''}</td>
                    <td>{disciplineById[d.discipline]?.name}</td>
                    <td><Chip tone={d.approvalStatus === 'approved' ? 'ok' : d.approvalStatus === 'superseded' ? 'mute' : 'warn'}>{APPROVAL_AR[d.approvalStatus]}</Chip></td>
                    <td><Chip tone={STATUS_TONE[d.status]}>{STATUS[d.status]}</Chip></td>
                  </tr>))}</tbody>
              </table>
            )}
            <Search projectId={projectId} />
          </div>
          {doc && <Detail key={doc.id} doc={doc} onClose={() => setSel(null)} toast={toast} />}
        </div>
      </section>
    </div>
  );
}

// ── search / retrieval test: "what would this agent be allowed to see?" ──
function Search({ projectId }) {
  const [query, setQuery] = useState('');
  const [who, setWho] = useState('user:supervisor');
  const [res, setRes] = useState(null);
  const run = () => {
    const principal = who.startsWith('user:') ? userPrincipal(who.slice(5)) : agentPrincipal(agents.find((a) => a.id === who.slice(6)));
    setRes(library.store.retrieve(query, { principal, projectId, limit: 6 }));
  };
  return (
    <div className="lib-search">
      <b>بحث بالمحتوى مع الاستشهاد</b>
      <div className="row">
        <input placeholder="اكتب سؤالاً أو كلمات…" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && run()} />
        <select value={who} onChange={(e) => setWho(e.target.value)} title="بحث بصلاحيات…">
          <optgroup label="مستخدم"><option value="user:supervisor">المشرف الفني</option><option value="user:engineer">مهندس</option><option value="user:management">إدارة</option></optgroup>
          <optgroup label="وكيل">{agents.map((a) => <option key={a.id} value={`agent:${a.id}`}>{a.short || a.name}</option>)}</optgroup>
        </select>
        <button onClick={run} disabled={!query.trim()}>بحث</button>
      </div>
      {res && (
        <ul className="hits">
          {res.hits.length === 0 && <li className="empty">لا نتائج ضمن الصلاحيات الحالية.</li>}
          {res.hits.map((h) => (
            <li key={h.chunkId}>
              <div><b dir="ltr">{h.documentNumber || h.title} {h.revision ? `Rev ${h.revision}` : ''}</b> · {h.locatorText} · <Chip tone={h.approvalStatus === 'approved' ? 'ok' : 'warn'}>{APPROVAL_AR[h.approvalStatus]}</Chip> <Chip tone={h.confidence === 'high' ? 'ok' : h.confidence === 'medium' ? 'warn' : 'bad'}>ثقة {{ high: 'عالية', medium: 'متوسطة', low: 'منخفضة' }[h.confidence]}</Chip></div>
              <blockquote>{h.evidence}</blockquote>
            </li>))}
          {res.notes.map((n, i) => <li key={`n${i}`} className="note">⚠ {n}</li>)}
          {res.denied > 0 && <li className="note">🔒 {res.denied} نتيجة مطابقة مخفية بحكم الصلاحيات.</li>}
        </ul>
      )}
    </div>
  );
}

// ── one document ──
function Detail({ doc, onClose, toast }) {
  const revs = library.store.revisions(doc.id);
  const [cmpTo, setCmpTo] = useState('');
  const [cmp, setCmp] = useState(null);
  const [page, setPage] = useState(0);
  const url = library.previewUrl(doc.id);
  const ext = (doc.name.match(/\.(\w+)$/)?.[1] || '').toLowerCase();
  const act = (fn, msg) => { try { library.act(fn); if (msg) toast?.(msg); } catch (e) { toast?.(e.message, 'warn'); } };
  const edit = (k, v) => act((s) => s.setMetadata(doc.id, { [k]: v }, 'المشرف الفني'));
  const compare = () => { try { setCmp(library.store.compare(cmpTo, doc.id)); } catch (e) { toast?.(e.message, 'warn'); } };
  const p = doc.pages[page];
  const ok = doc.status === 'ready';

  return (
    <aside className="lib-detail">
      <header><h3>{doc.title}</h3><button className="ghost" onClick={onClose}>✕</button></header>
      <div className="meta">
        <label>رقم المستند<input dir="ltr" defaultValue={doc.documentNumber || ''} placeholder="غير محدد" onBlur={(e) => e.target.value !== (doc.documentNumber || '') && edit('documentNumber', e.target.value.trim() || null)} /><i>{doc.metadataSource.documentNumber === 'user' ? 'يدوي' : 'مستخرج'}</i></label>
        <label>المراجعة<input dir="ltr" defaultValue={doc.revision || ''} placeholder="غير محددة" onBlur={(e) => e.target.value !== (doc.revision || '') && edit('revision', e.target.value.trim().toUpperCase() || null)} /><i>{doc.metadataSource.revision === 'user' ? 'يدوي' : 'مستخرج'}</i></label>
        <label>النوع<select value={doc.docType} onChange={(e) => edit('docType', e.target.value)}>{DOC_TYPES.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select><i>{doc.metadataSource.docType === 'user' ? 'يدوي' : `مصنَّف (${Math.round((doc.classification?.typeConfidence || 0) * 100)}%)`}</i></label>
        <label>التخصص / المجموعة المعرفية<select value={doc.discipline} onChange={(e) => edit('discipline', e.target.value)}>{DISCIPLINES.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select><i>{doc.metadataSource.discipline === 'user' ? 'يدوي' : `مصنَّف (${Math.round((doc.classification?.disciplineConfidence || 0) * 100)}%)`}</i></label>
        <label>حالة الاعتماد<select value={doc.approvalStatus} onChange={(e) => act((s) => s.setApproval(doc.id, e.target.value, 'المشرف الفني'), 'تم تسجيل تغيير الاعتماد')}>{APPROVAL.map((a) => <option key={a} value={a}>{APPROVAL_AR[a]}</option>)}</select></label>
        <small>رُفع {doc.uploadedAt.slice(0, 10)} بواسطة {doc.uploadedBy} · المصدر: {doc.source} · <span dir="ltr">{doc.hash.slice(0, 10)}</span></small>
      </div>

      {doc.warnings.length > 0 && <ul className="warns">{doc.warnings.map((w, i) => <li key={i} className={w.severity}>{w.message}</li>)}</ul>}
      {!ok && <p className="lib-note">⚠ هذا المستند {STATUS[doc.status]} — لا يُحتسَب محتوى ما لم يُقرأ كدليل في أي تقرير.</p>}

      <section>
        <h4>إسناد إلى وكلاء (يمنحهم صلاحية القراءة)</h4>
        <div className="agents">{agents.map((a) => (
          <label key={a.id}><input type="checkbox" checked={doc.assignedAgents.includes(a.id)} onChange={(e) => act((s) => (e.target.checked ? s.assign(doc.id, a.id, 'المشرف الفني') : s.unassign(doc.id, a.id, 'المشرف الفني')))} />{a.short || a.name}</label>
        ))}</div>
        <label className="restrict"><input type="checkbox" checked={!!doc.access.restricted} onChange={(e) => act((s) => s.setAccess(doc.id, { ...doc.access, restricted: e.target.checked }, 'المشرف الفني'))} /> مقيَّد: لا يقرؤه إلا الوكلاء المسند إليهم والمشرف</label>
      </section>

      <section>
        <h4>المراجعات ({revs.length})</h4>
        <ul className="revs">{revs.map((r) => <li key={r.id} className={r.id === doc.id ? 'on' : ''}><span dir="ltr">{r.revision ? `Rev ${r.revision}` : 'بلا مراجعة'}</span> · {APPROVAL_AR[r.approvalStatus]} · {r.uploadedAt.slice(0, 10)}</li>)}</ul>
        {revs.length > 1 && (
          <div className="row">
            <select value={cmpTo} onChange={(e) => setCmpTo(e.target.value)}><option value="">قارن مع…</option>{revs.filter((r) => r.id !== doc.id).map((r) => <option key={r.id} value={r.id}>Rev {r.revision || '؟'}</option>)}</select>
            <button onClick={compare} disabled={!cmpTo}>قارن</button>
          </div>
        )}
        {cmp && (
          <div className="cmp">
            <b>{cmp.summary.identical ? 'لا فروق' : `${cmp.summary.textChanges} تغيير نصي · ${cmp.summary.cellChanges} تغيير في الخلايا`}</b>
            {cmp.warnings.map((w, i) => <p key={i} className="lib-note">⚠ {w.message}</p>)}
            <ul>{cmp.cellChanges.slice(0, 12).map((c, i) => <li key={`c${i}`}>{c.where}{c.row ? ` — صف ${c.row} عمود ${c.col}` : ''}: <s>{String(c.before ?? '')}</s> ← <b>{String(c.after ?? c.type)}</b></li>)}
              {cmp.textChanges.slice(0, 12).map((c, i) => <li key={`t${i}`}>{c.locator}: {c.before && <s>{c.before.slice(0, 80)}</s>} {c.after && <b>{c.after.slice(0, 80)}</b>}</li>)}</ul>
          </div>
        )}
      </section>

      {url && (ext === 'pdf' || ['png', 'jpg', 'jpeg'].includes(ext)) && (
        <section><h4>معاينة الأصل</h4>{ext === 'pdf' ? <iframe title="preview" src={url} className="pv" /> : <img alt={doc.title} src={url} className="pv" />}</section>
      )}

      <section>
        <h4>المعلومات المستخرجة</h4>
        {doc.pages.length > 0 ? (
          <>
            <div className="pager">{doc.pages.map((x, i) => <button key={x.n} className={i === page ? 'on' : ''} onClick={() => setPage(i)}>{x.label || `ص ${x.n}`}</button>)}</div>
            {p && (<>
              <p className="lib-note">طريقة القراءة: {{ 'text-layer': 'طبقة النص', ocr: `OCR (ثقة ${Math.round(p.confidence || 0)}%)`, sheet: 'ورقة بيانات', section: 'قسم', none: 'لم تُقرأ' }[p.method] || p.method}</p>
              <pre className="txt">{p.text || '(لا نص مستخرج)'}</pre>
            </>)}
          </>
        ) : <p className="empty">لا محتوى مستخرج.</p>}
        {doc.tables.slice(0, 4).map((t) => (
          <div key={t.id} className="tbl"><b>جدول {t.sheet ? `«${t.sheet}»` : `(ص ${t.page})`} — {t.method === 'layout-heuristic' ? 'مكتشف بالتخمين، راجعه' : 'مُستخرَج'}</b>
            <table><tbody>{t.rows.slice(0, 10).map((r, i) => <tr key={i}>{r.map((c, j) => i === 0 ? <th key={j}>{c}</th> : <td key={j}>{c}</td>)}</tr>)}</tbody></table>
          </div>))}
      </section>

      <footer>
        <button onClick={() => library.reprocess(doc.id, 'المشرف الفني').then(() => toast?.('أُعيدت المعالجة')).catch((e) => toast?.(e.message, 'warn'))}>إعادة المعالجة</button>
        <button className="danger" onClick={() => { act((s) => s.archive(doc.id, 'المشرف الفني'), 'أُرشف المستند (لم يُحذف)'); onClose(); }}>أرشفة</button>
      </footer>
    </aside>
  );
}
