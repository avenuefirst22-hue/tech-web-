import React, { useState } from 'react';
import { agentById } from '../engine/layout.js';
import { brand } from '../config/brand.js';
import { fmtTime } from '../i18n/ar.js';

const typeColor = { stage: brand.colors.info, approval: brand.colors.warn, deliverable: brand.colors.ok, system: brand.colors.muted, move: brand.colors.violet, review: brand.colors.warn, plan: brand.colors.gold, collab: brand.colors.violet, meeting: brand.colors.violet };

export default function Feed({ state, onSelect }) {
  const [open, setOpen] = useState(true);
  return (
    <section className={`feed ${open ? '' : 'closed'}`}>
      <header>
        <b>النشاط المباشر</b>
        <small>{state.activity.length} حدثاً</small>
        <button className="mini" onClick={() => setOpen(!open)}>{open ? 'إخفاء ▾' : 'إظهار ▴'}</button>
      </header>
      {open && (
        <ul>
          {state.activity.slice(0, 60).map((a) => (
            <li key={a.id} className={a.taskId ? 'link' : ''} onClick={() => a.taskId && onSelect({ kind: 'task', id: a.taskId })}>
              <time dir="ltr">{fmtTime(a.ts)}</time>
              <i style={{ background: typeColor[a.type] }} />
              <span>{a.text}</span>
              {a.agentId && <small style={{ color: agentById[a.agentId]?.color }}>{agentById[a.agentId]?.short}</small>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
