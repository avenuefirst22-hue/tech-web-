import React from 'react';
import { brand } from '../config/brand.js';
import { priorities } from '../config/demo.js';
import { t } from '../i18n/ar.js';

export const priorityById = Object.fromEntries(priorities.map((p) => [p.id, p]));

export function StatusPill({ status }) {
  const c = brand.status[status] || brand.status.idle;
  return <span className="pill" style={{ '--c': c }}><i />{t.agentStatus[status] || status}</span>;
}

export function TaskPill({ status }) {
  const c = { running: brand.colors.info, awaiting_approval: brand.colors.warn, completed: brand.colors.ok, rejected: brand.colors.danger, blocked: brand.colors.warn, failed: brand.colors.danger, cancelled: brand.colors.muted || '#6f849d' }[status];
  return <span className="pill" style={{ '--c': c }}><i />{t.taskStatus[status]}</span>;
}

export function AgentDot({ agent, size = 30 }) {
  return (
    <span className="agent-dot" style={{ width: size, height: size, background: agent.color, fontSize: size * 0.42 }}>
      {(agent.short || agent.name).slice(0, 1)}
    </span>
  );
}

/** Keep Latin codes (document numbers) left-to-right inside RTL text. */
export const Code = ({ children }) => <bdi dir="ltr" className="code">{children}</bdi>;

/** Export a deliverable as Word / Excel / DXF (loaded on demand so the main bundle stays small). */
export async function exportDeliverableAs(d, format) {
  const { exportDeliverable } = await import('../lib/office.js');
  return exportDeliverable(d, format);
}

export function downloadDeliverable(d) {
  const blob = new Blob(['﻿' + d.markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${d.docNo}-Rev${d.rev}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
