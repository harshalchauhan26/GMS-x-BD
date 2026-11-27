import type { Line } from '../data/types';

/**
 * AI boundary. Everything that says "Do with AI" goes through here so a real model call can replace the body
 * without touching UI. Keys never reach the UI; they belong server-side.
 */
export async function runAI(line: Line | null, prompt: string, orgContext: string): Promise<string> {
  await new Promise(r => setTimeout(r, 500));
  const about = line ? `"${line.title || 'this line'}"` : 'your request';
  return [
    `Mocked response (no model connected). Context used: ${orgContext || 'none'}.`,
    `For ${about}, based on "${prompt.slice(0, 80)}":`,
    '1. Confirm the decision maker and the next meeting date.',
    '2. Send a short recap with the agreed scope and price band.',
    '3. Set a follow-up for three working days out.',
  ].join('\n');
}

/**
 * "Map my thoughts": free text in, a draft outline (indented "- " lines) out. Mocked: each sentence becomes a top-level line,
 * the first two get starter sub-lines. A real model call replaces the body, the contract stays.
 */
export async function mapThoughts(text: string, orgContext: string): Promise<string> {
  await new Promise(r => setTimeout(r, 500));
  const parts = text.split(/[\n.;]+/).map(x => x.trim()).filter(Boolean).slice(0, 12);
  void orgContext;
  return parts.map((p, i) => `- ${p.slice(0, 90)}\n${i < 2 ? '  - Clarify scope and decision maker\n    - Confirm budget range\n  - Agree owner and next date\n' : ''}`).join('');
}
