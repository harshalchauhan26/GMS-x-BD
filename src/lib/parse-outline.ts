export interface OutlineNode { title: string; children: OutlineNode[] }

const BULLET = /^([-*+•]|\d+[.)])\s+(\[[ xX]\]\s+)?/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
const width = (s: string) => s.replace(/\t/g, '    ').length;

/**
 * Indented text or markdown (bullets, numbered lists, # headings) -> nested lines.
 * Nesting follows indentation; a heading opens a level that the bullets under it hang from.
 * Anything deeper than maxDepth is kept at maxDepth, and levels never skip.
 */
export function parseOutline(text: string, maxDepth: number): OutlineNode[] {
  const rows = text.split(/\r?\n/).filter(l => l.trim());
  const minHeading = Math.min(...rows.map(r => HEADING.exec(r)?.[1].length ?? 99));
  const flat: { title: string; depth: number }[] = [];
  let stack: number[] = [], base = 0, plainAt: number | null = null;
  for (const raw of rows) {
    const h = HEADING.exec(raw);
    if (h) { const d = h[1].length - minHeading; flat.push({ title: h[2].trim(), depth: d }); base = d + 1; stack = []; plainAt = null; continue; }
    const lead = /^\s*/.exec(raw)![0], rest = raw.slice(lead.length), body = rest.replace(BULLET, '').trim();
    if (!body) continue;
    const w = width(lead), isBullet = BULLET.test(rest);
    // a bullet at the same indent as the plain line above it is that line's child ("Title" then "- item")
    const eff = isBullet && plainAt === w ? w + 0.5 : w;
    if (!isBullet) plainAt = w;
    while (stack.length && stack[stack.length - 1] > eff) stack.pop();
    if (!stack.length || stack[stack.length - 1] < eff) stack.push(eff);
    flat.push({ title: body, depth: base + stack.length - 1 });
  }
  const root: OutlineNode[] = [], path: OutlineNode[][] = [root];
  let prev = -1;
  for (const f of flat) {
    const depth = Math.min(f.depth, prev + 1, maxDepth);
    const node: OutlineNode = { title: f.title, children: [] };
    path[depth].push(node);
    path[depth + 1] = node.children;
    path.length = depth + 2;
    prev = depth;
  }
  return root;
}

export const countNodes = (n: OutlineNode[]): number => n.reduce((a, x) => a + 1 + countNodes(x.children), 0);

/** Nodes back to indented "- " text (used to show the AI draft for editing). */
export const toText = (n: OutlineNode[], d = 0): string =>
  n.map(x => `${'  '.repeat(d)}- ${x.title}\n${toText(x.children, d + 1)}`).join('');
