/* Copies the browser OCR files into public/static/vendor so they are served from our own origin
   (CSP script-src 'self'; no CDN). Run after updating pdfjs-dist or tesseract.js: `npm run vendor:ocr`.

   - pdfjs-dist: renders scanned PDF pages to a canvas (module + worker + wasm image decoders)
   - tesseract.js + tesseract.js-core: OCR in a Web Worker (LSTM-only cores; the worker picks the
     fastest one the browser supports)
   - language models: tessdata_fast from the official tesseract-ocr GitHub repository, downloaded
     only when missing (eng, hin, mar, spa) */
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'public', 'static', 'vendor')
const pkgDir = (name, from) => dirname(require.resolve(`${name}/package.json`, from ? { paths: [from] } : undefined))

const copy = (from, to) => { mkdirSync(dirname(to), { recursive: true }); copyFileSync(from, to) }

const pdfjs = pkgDir('pdfjs-dist')
for (const f of ['build/pdf.min.mjs', 'build/pdf.worker.min.mjs', 'LICENSE']) copy(join(pdfjs, f), join(out, 'pdfjs', f.replace('build/', '')))
for (const f of ['openjpeg.wasm', 'jbig2.wasm', 'qcms_bg.wasm', 'LICENSE_OPENJPEG', 'LICENSE_JBIG2', 'LICENSE_QCMS', 'LICENSE_PDFJS_OPENJPEG', 'LICENSE_PDFJS_JBIG2', 'LICENSE_PDFJS_QCMS']) {
  if (existsSync(join(pdfjs, 'wasm', f))) copy(join(pdfjs, 'wasm', f), join(out, 'pdfjs', 'wasm', f))
}

const tess = pkgDir('tesseract.js')
copy(join(tess, 'dist', 'tesseract.esm.min.js'), join(out, 'tesseract', 'tesseract.esm.min.js'))
copy(join(tess, 'dist', 'worker.min.js'), join(out, 'tesseract', 'worker.min.js'))
copy(join(tess, 'LICENSE.md'), join(out, 'tesseract', 'LICENSE.md'))
const core = pkgDir('tesseract.js-core', tess)
for (const f of ['tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-lstm.wasm.js']) copy(join(core, f), join(out, 'tesseract', 'core', f))

const LANGS = ['eng', 'hin', 'mar', 'spa']
for (const lang of LANGS) {
  const file = join(out, 'tesseract', 'lang', `${lang}.traineddata`)
  if (existsSync(file)) continue
  const url = `https://github.com/tesseract-ocr/tessdata_fast/raw/main/${lang}.traineddata`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, new Uint8Array(await res.arrayBuffer()))
}
console.log('vendor ok:', out)
