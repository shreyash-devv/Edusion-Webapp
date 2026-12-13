/* Edusion: reads the scanned pages of a PDF in the browser. Loaded on demand by app.js.
   PDF.js renders each page to a canvas; tesseract.js reads it in a Web Worker. The file never
   leaves the device for this step, and there is no rate limit or cost.
   Everything is served from /static/vendor (script-src 'self'); the WebAssembly runs inside the
   workers, whose own responses carry no CSP, so the page's CSP needs no 'wasm-unsafe-eval'. */

const V = '/static/vendor';
/* tesseract's mean confidence (0-100). Clean print scores ~90+, blurred or noisy scans < 40. */
export const LOW_CONFIDENCE = 45;
const DEVA = /[ऀ-ॿ]/g, LATIN = /[A-Za-zÀ-ɏ]/g;
const count = (s, re) => (s.match(re) || []).length;
export const scriptOf = (text) => count(text, DEVA) > count(text, LATIN) ? 'deva' : 'latin';

let pdfjsPromise;
function loadPdfjs() {
  pdfjsPromise ||= import(`${V}/pdfjs/pdf.min.mjs`).then((m) => {
    m.GlobalWorkerOptions.workerSrc = `${V}/pdfjs/pdf.worker.min.mjs`;
    return m;
  });
  return pdfjsPromise;
}

export async function openPdf(file) {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  // no eval and no @font-face: glyphs are drawn as paths, which also renders legacy Indic fonts correctly
  return pdfjs.getDocument({ data, isEvalSupported: false, disableFontFace: true, wasmUrl: `${V}/pdfjs/wasm/`, useSystemFonts: false }).promise;
}

/** Frees the document and its PDF.js worker (never throws: cleanup must not lose finished work). */
export function closePdf(doc) {
  try { Promise.resolve(doc.loadingTask.destroy()).catch(() => {}); } catch {}
}

/** Renders one page to a canvas about `width` pixels wide (~200-250 dpi for A4: what OCR likes). */
export async function renderPage(doc, pageNo, width = 2000) {
  const page = await doc.getPage(pageNo);
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(4, Math.max(1.5, width / base.width));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, canvas, viewport, background: '#ffffff' }).promise;
  page.cleanup();
  return canvas;
}

/** A smaller JPEG of a page, for the server's vision fallback. */
export async function pageJpeg(doc, pageNo) {
  const canvas = await renderPage(doc, pageNo, 1600);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  canvas.width = canvas.height = 0;
  return blob;
}

async function createReader(langs) {
  const { default: Tesseract } = await import(`${V}/tesseract/tesseract.esm.min.js`);
  return Tesseract.createWorker(langs, 1 /* LSTM only */, {
    workerPath: `${V}/tesseract/worker.min.js`,
    corePath: `${V}/tesseract/core`,
    langPath: `${V}/tesseract/lang`,
    workerBlobURL: false, // a same-origin worker URL, so no blob: in worker-src
    gzip: false,
    cacheMethod: 'write' // models are cached in IndexedDB after the first download
  });
}

/* Spanish read with the English model loses its accents (2.4% character errors in our test, 0% with
   'spa' first); Marathi read without the 'mar' model drops words (6-9% vs 0.5%). So each page is read
   with the model set for its script, and read again with the other set when the result shows the
   page is in a different script or language. */
const SPANISH = /\b(?:el|los|las|del|que|una|por|para|con|como|es|son|está)\b/gi;
const looksSpanish = (text) => /[ñ¿¡]/.test(text) || count(text, SPANISH) >= 4;

/**
 * OCRs the given 1-based pages. onProgress({ n, total, page }) fires before each page.
 * langs: the server's hint (tesseract model names). Returns { results: [{ page, text, confidence }] }.
 * Throws if the engine can't start.
 */
export async function ocrPages(file, pages, langs, onProgress) {
  const doc = await openPdf(file);
  const hint = new Set(langs && langs.length ? langs : ['eng']);
  const sets = {
    latin: hint.has('spa') ? ['spa', 'eng'] : ['eng'],
    deva: hint.has('mar') ? ['mar', 'hin', 'eng'] : ['hin', 'mar', 'eng'],
  };
  const readers = {};
  const reader = async (kind) => {
    const key = sets[kind].join('+');
    readers[key] ||= createReader(sets[kind]);
    return readers[key];
  };
  let kind = hint.has('hin') || hint.has('mar') ? 'deva' : 'latin';
  const results = [];
  try {
    for (let i = 0; i < pages.length; i++) {
      const page = pages[i];
      onProgress && onProgress({ n: i + 1, total: pages.length, page });
      const canvas = await renderPage(doc, page);
      let data = (await (await reader(kind)).recognize(canvas)).data;
      let text = data.text || '';
      const script = scriptOf(text);
      const wrongSet = script !== kind && text.trim().length >= 20;
      const spanish = script === 'latin' && sets.latin[0] !== 'spa' && looksSpanish(text);
      if (wrongSet || data.confidence < 70 || spanish) {
        if (spanish) sets.latin = ['spa', 'eng'];
        const other = wrongSet || spanish ? script : kind === 'latin' ? 'deva' : 'latin';
        const retry = (await (await reader(other)).recognize(canvas)).data;
        if (retry.confidence >= data.confidence || spanish) { data = retry; text = retry.text || ''; kind = other; }
      }
      canvas.width = canvas.height = 0; // free the bitmap now, not at GC time
      results.push({ page, text: text.trim(), confidence: Math.round(data.confidence || 0) });
    }
  } finally {
    for (const r of Object.values(readers)) r.then((w) => w.terminate()).catch(() => {});
    closePdf(doc);
  }
  return { results };
}
