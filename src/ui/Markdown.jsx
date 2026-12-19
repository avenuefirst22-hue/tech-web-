// Tiny Markdown renderer (headings, bold, italics, code, lists, tables,
// blockquotes) — enough for the deliverable preview, no dependency.
import React from 'react';

const inline = (s) => {
  const parts = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|_[^_]+_)/g;
  let last = 0, m, k = 0;
  while ((m = re.exec(s))) {
    if (m.index > last) parts.push(s.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('**')) parts.push(<strong key={k++}>{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith('`')) parts.push(<code key={k++} dir="ltr">{tok.slice(1, -1)}</code>);
    else parts.push(<em key={k++}>{tok.slice(1, -1)}</em>);
    last = m.index + tok.length;
  }
  if (last < s.length) parts.push(s.slice(last));
  return parts;
};

export default function Markdown({ text }) {
  const lines = (text || '').split('\n');
  const out = [];
  let i = 0, key = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (/^\|/.test(l) && /^\|[-| ]+\|$/.test(lines[i + 1] || '')) {
      const head = l.split('|').slice(1, -1).map((c) => c.trim());
      const rows = [];
      i += 2;
      while (i < lines.length && /^\|/.test(lines[i])) { rows.push(lines[i].split('|').slice(1, -1).map((c) => c.trim())); i++; }
      out.push(
        <table key={key++}>
          <thead><tr>{head.map((h, j) => <th key={j}>{inline(h)}</th>)}</tr></thead>
          <tbody>{rows.map((r, a) => <tr key={a}>{r.map((c, j) => <td key={j}>{inline(c)}</td>)}</tr>)}</tbody>
        </table>
      );
      continue;
    }
    if (/^# /.test(l)) out.push(<h1 key={key++}>{inline(l.slice(2))}</h1>);
    else if (/^## /.test(l)) out.push(<h2 key={key++}>{inline(l.slice(3))}</h2>);
    else if (/^> /.test(l)) out.push(<blockquote key={key++}>{inline(l.slice(2))}</blockquote>);
    else if (/^- /.test(l)) {
      const items = [];
      while (i < lines.length && /^- /.test(lines[i])) { items.push(lines[i].slice(2)); i++; }
      out.push(<ul key={key++}>{items.map((it, j) => <li key={j}>{inline(it.replace(/^\[x\] /, '✓ '))}</li>)}</ul>);
      continue;
    } else if (l.trim()) out.push(<p key={key++}>{inline(l)}</p>);
    i++;
  }
  return <div className="md">{out}</div>;
}
