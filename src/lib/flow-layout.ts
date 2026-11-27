/** Tidy tree layout for the flowchart. Pure: no React, no store. */
export interface FlowNode { id: string; children: FlowNode[]; collapsed?: boolean }
export interface FlowGroup { key: string; label?: string; color?: string; roots: FlowNode[] }
export type Dir = 'lr' | 'tb';
export interface Placed { id: string; x: number; y: number; w: number; h: number; depth: number; parentId: string | null; childCount: number; collapsed: boolean }
export interface Header { key: string; label: string; color?: string; x: number; y: number }
export interface Layout { placed: Placed[]; headers: Header[]; width: number; height: number }

export const HEADER = 30;
export const GAP_MAIN = 64;   // between depths
export const GAP_CROSS = 16;  // between siblings

/**
 * lr: depth runs left to right, siblings stack downwards. tb: depth runs downwards, siblings sit side by side.
 * Internally works in (main, cross) axes, then maps to x/y. A parent is centred on the span of its visible children.
 */
export function layoutFlow(groups: FlowGroup[], dims: (depth: number) => { w: number; h: number }, dir: Dir): Layout {
  const main = (d: number) => (dir === 'lr' ? dims(d).w : dims(d).h);
  const cross = (d: number) => (dir === 'lr' ? dims(d).h : dims(d).w);
  const visible = (n: FlowNode) => (n.collapsed ? [] : n.children);

  // main-axis start of each depth: widest node at the depth before it, plus the gap
  let maxDepth = 0;
  const scan = (n: FlowNode, d: number) => { maxDepth = Math.max(maxDepth, d); visible(n).forEach(c => scan(c, d + 1)); };
  groups.forEach(g => g.roots.forEach(r => scan(r, 0)));
  const mainAt: number[] = [];
  for (let d = 0, at = dir === 'tb' ? HEADER : 0; d <= maxDepth; d++) { mainAt[d] = at; at += main(d) + GAP_MAIN; }

  const extent = (n: FlowNode, d: number): number => {
    const kids = visible(n);
    if (!kids.length) return cross(d);
    return Math.max(cross(d), kids.reduce((a, c) => a + extent(c, d + 1), 0) + GAP_CROSS * (kids.length - 1));
  };

  const placed: Placed[] = [], headers: Header[] = [];
  let width = 0, height = 0;
  const put = (n: FlowNode, d: number, start: number, parentId: string | null): number => {
    const kids = visible(n), ext = extent(n, d);
    let c = start;
    const centres: number[] = [];
    kids.forEach(k => { const e = extent(k, d + 1); centres.push(c + (e - cross(d + 1)) / 2 + cross(d + 1) / 2); put(k, d + 1, c, n.id); c += e + GAP_CROSS; });
    const centre = kids.length ? (centres[0] + centres[centres.length - 1]) / 2 : start + cross(d) / 2;
    const cs = centre - cross(d) / 2;
    const p: Placed = dir === 'lr'
      ? { id: n.id, x: mainAt[d], y: cs, w: main(d), h: cross(d), depth: d, parentId, childCount: n.children.length, collapsed: !!n.collapsed }
      : { id: n.id, x: cs, y: mainAt[d], w: cross(d), h: main(d), depth: d, parentId, childCount: n.children.length, collapsed: !!n.collapsed };
    placed.push(p);
    width = Math.max(width, p.x + p.w); height = Math.max(height, p.y + p.h);
    return ext;
  };

  let cursor = 0;
  for (const g of groups) {
    const hasHeader = !!g.label;
    const begin = cursor + (dir === 'lr' && hasHeader ? HEADER : 0);
    if (hasHeader) headers.push({ key: g.key, label: g.label!, color: g.color, x: dir === 'lr' ? 0 : cursor, y: dir === 'lr' ? cursor : 0 });
    let c = begin;
    for (const r of g.roots) { c += put(r, 0, c, null) + GAP_CROSS; }
    cursor = Math.max(c, begin) + GAP_CROSS * 2;
  }
  headers.forEach(h => { width = Math.max(width, h.x + 160); height = Math.max(height, h.y + HEADER); });
  return { placed, headers, width, height };
}

/** Elbow connector from a parent's outgoing edge to a child's incoming edge. */
export function elbow(p: Placed, c: Placed, dir: Dir): string {
  if (dir === 'lr') {
    const x1 = p.x + p.w, y1 = p.y + p.h / 2, x2 = c.x, y2 = c.y + c.h / 2, mx = x1 + GAP_MAIN / 2;
    return `M${x1} ${y1}H${mx}V${y2}H${x2}`;
  }
  const x1 = p.x + p.w / 2, y1 = p.y + p.h, x2 = c.x + c.w / 2, y2 = c.y, my = y1 + GAP_MAIN / 2;
  return `M${x1} ${y1}V${my}H${x2}V${y2}`;
}

/** Where the child-count bubble sits: on the stub leaving the parent. */
export const bubbleAt = (p: Placed, dir: Dir) =>
  dir === 'lr' ? { x: p.x + p.w + GAP_MAIN / 4, y: p.y + p.h / 2 } : { x: p.x + p.w / 2, y: p.y + p.h + GAP_MAIN / 4 };
