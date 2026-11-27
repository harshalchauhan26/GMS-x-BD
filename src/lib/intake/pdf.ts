/** Largest upload we read. Bigger files freeze the tab and are never call transcripts. */
export const MAX_UPLOAD_BYTES = 30 * 1024 * 1024;

/** Text out of a PDF, in the browser. pdf.js is loaded only when a PDF is actually uploaded, so it costs nothing otherwise. */
export async function pdfToText(file: Blob): Promise<string> {
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('This file is larger than 30 MB.');
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  // an uploaded PDF is untrusted: no script evaluation (the CVE-2024-4367 path), no forms/XFA, no fetching anything
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, enableXfa: false, disableAutoFetch: true, disableStream: true }).promise;
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    let page = '';
    for (const it of content.items) if ('str' in it) page += it.str + (it.hasEOL ? '\n' : '');
    pages.push(page);
  }
  const text = pages.join('\n').trim();
  if (!text) throw new Error('This PDF has no readable text (it may be scanned images).');
  return text;
}
