export interface Parsed { title: string; text: string; participants: string[]; date?: string }

const SPEAKER = /^([A-Z][\w.'-]*(?: [A-Z][\w.'-]*){0,3}):\s+\S/;
const speakers = (text: string) => [...new Set(text.split('\n').map(l => SPEAKER.exec(l)?.[1]).filter((x): x is string => !!x))];
const baseName = (f: string) => f.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim() || 'Untitled call';

/** .vtt / .srt: drop the header, cue numbers and timestamps; keep "<v Name>" voice tags as "Name: ". */
function fromCaptions(raw: string): string {
  const out: string[] = [];
  for (const line of raw.replace(/\r/g, '').split('\n')) {
    const l = line.trim();
    if (!l || /^WEBVTT/i.test(l) || /^\d+$/.test(l) || /-->/.test(l) || /^(NOTE|STYLE)\b/.test(l)) continue;
    out.push(l.replace(/<v\s+([^>]+)>/i, '$1: ').replace(/<\/?[^>]+>/g, '').trim());
  }
  return out.join('\n');
}

/** .json: Fireflies-style { title, date, sentences: [{ speaker_name, text }] }, or a plain array of { speaker, text }. */
function fromJson(raw: string): Partial<Parsed> & { text: string } {
  const j = JSON.parse(raw);
  const t = j.data?.transcript ?? j.transcript ?? j;
  const rows: { speaker_name?: string; speaker?: string; text?: string }[] = Array.isArray(t) ? t : t.sentences ?? t.segments ?? [];
  const text = rows.length ? rows.map(r => `${r.speaker_name ?? r.speaker ?? 'Speaker'}: ${r.text ?? ''}`).join('\n') : typeof t.text === 'string' ? t.text : JSON.stringify(t);
  return { text, title: typeof t.title === 'string' ? t.title : undefined, date: typeof t.date === 'string' || typeof t.date === 'number' ? new Date(t.date).toISOString() : undefined,
    participants: Array.isArray(t.participants) ? t.participants.map(String) : undefined };
}

/** Turn an uploaded file's text into a transcript. Throws a readable error for unreadable JSON. */
export function parseTranscriptFile(fileName: string, raw: string): Parsed {
  const ext = /\.([a-z0-9]+)$/i.exec(fileName)?.[1].toLowerCase();
  let text = raw.replace(/\r/g, '').trim(), title: string | undefined, date: string | undefined, participants: string[] | undefined;
  if (ext === 'json') {
    try { const j = fromJson(raw); text = j.text; title = j.title; date = j.date; participants = j.participants; }
    catch { throw new Error('That JSON file could not be read.'); }
  } else if (ext === 'vtt' || ext === 'srt') text = fromCaptions(raw);
  if (!text.trim()) throw new Error('The file has no text in it.');
  return { title: title || baseName(fileName), text, participants: participants?.length ? participants : speakers(text), date };
}

// ---------------------------------------------------------------- Otter-style exports (PDF or text)
// Layout: a title line, a date line ("Fri, Aug 01, 2025 2:58PM • 59:41"), SUMMARY KEYWORDS and SPEAKERS blocks, then turns:
//   "Rishab Mehra 02:19"  followed by the speech (wrapped over several lines). Several calls can sit in one file.
const NOISE = /otter\.ai|^\s*-\s*\d+\s*-\s*$/i;
const DATE_LINE = /^(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,\s+)?([A-Z][a-z]{2,8})\s+(\d{1,2}),\s+(\d{4})\s+(\d{1,2}):(\d{2})\s*([AP]M)/i;
const NAME = /^[A-Z][\w.'()&-]*(?: [\w.'()&-]+){0,4}$/;
const HEADER = /^(.{1,60}?)\s+(\d{1,2}:\d{2}(?::\d{2})?)$/;
const BARE_TIME = /^\d{1,2}:\d{2}(?::\d{2})?$/;

const turnHeader = (l: string): string | null => {
  if (BARE_TIME.test(l)) return 'Unknown';
  const m = HEADER.exec(l);
  return m && NAME.test(m[1]) && !/[.!?,:;]$/.test(m[1]) ? m[1] : null;
};
const isoDate = (l: string): string | undefined => {
  const m = DATE_LINE.exec(l); if (!m) return undefined;
  const d = new Date(`${m[1]} ${m[2]}, ${m[3]} ${m[4]}:${m[5]} ${m[6].toUpperCase()}`);
  return isNaN(+d) ? undefined : d.toISOString();
};

export function parseOtter(raw: string, fallbackTitle: string, loose = false): Parsed[] | null {
  const lines = raw.replace(/\r/g, '').split('\n').map(l => l.trim()).filter(l => l && !NOISE.test(l));
  const starts = lines.map((l, i) => (i > 0 && DATE_LINE.test(l) ? i : -1)).filter(i => i >= 0);
  // plain .txt files only count as Otter exports when they carry its markers; a PDF may be looser
  if (!starts.length && !loose && !lines.some(l => /^SPEAKERS$/i.test(l))) return null;
  const segs = starts.length ? starts.map((s, k) => ({ title: lines[s - 1], date: isoDate(lines[s]), from: s + 1, to: (starts[k + 1] ?? lines.length + 1) - 1 }))
    : [{ title: fallbackTitle, date: undefined as string | undefined, from: 0, to: lines.length }];
  const out: Parsed[] = [];
  for (const seg of segs) {
    const body = lines.slice(seg.from, seg.to);
    const first = body.findIndex(l => turnHeader(l) !== null);
    if (first < 0) continue;
    const turns: { name: string; text: string }[] = [];
    for (const l of body.slice(first)) {
      const h = turnHeader(l);
      if (h) turns.push({ name: h, text: '' }); else if (turns.length) turns[turns.length - 1].text += (turns[turns.length - 1].text ? ' ' : '') + l;
    }
    const real = turns.filter(t => t.text);
    if (real.length < 2) continue;
    const sp = body.findIndex(l => /^SPEAKERS$/i.test(l));
    const listed = sp >= 0 && sp < first ? body.slice(sp + 1, first).join(' ').split(',').map(s => s.trim()) : [];
    const names = [...new Set([...listed, ...real.map(t => t.name)])].filter(n => n && n !== 'Unknown' && !/^Speaker \d+$/i.test(n));
    out.push({ title: seg.title, date: seg.date, participants: names, text: real.map(t => `${t.name}: ${t.text}`).join('\n') });
  }
  return out.length ? out : null;
}

/** djb2 over the text: stable id so uploading the same file twice does not import it twice. */
export const fingerprint = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + '-' + s.length; };

/** Any uploaded file -> one or more transcripts (an Otter export can hold several calls). PDF text comes in as `raw`. */
export function parseUpload(fileName: string, raw: string): Parsed[] {
  const ext = /\.([a-z0-9]+)$/i.exec(fileName)?.[1].toLowerCase();
  if (ext === 'pdf' || ext === 'txt' || ext === 'md') {
    const otter = parseOtter(raw, baseName(fileName), ext === 'pdf');
    if (otter) return otter;
  }
  if (ext === 'pdf') {
    const text = raw.replace(/\r/g, '').split('\n').map(l => l.trim()).filter(l => l && !NOISE.test(l)).join('\n');
    if (!text) throw new Error('The file has no text in it.');
    return [{ title: baseName(fileName), text, participants: speakers(text) }];
  }
  return [parseTranscriptFile(fileName, raw)];
}
