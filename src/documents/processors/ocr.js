// ─────────────────────────────────────────────────────────────
// OCR engines. The pipeline only needs:   engine.recognize(imageBytes) → { text, confidence, words? }
//   TesseractOcr  real OCR (tesseract.js, English + Arabic). Language data (~10–25 MB) is
//                 downloaded on first use and cached (Node: .cache/tessdata, browser: IndexedDB).
//                 Needs network the first time; accuracy on Arabic engineering drawings is
//                 LOW-to-moderate — always shown with its confidence and flagged when weak.
//   FakeOcr       for tests that must not depend on the network.
// A cloud OCR / vision-model engine can implement the same interface (server-side).
// ─────────────────────────────────────────────────────────────
export class TesseractOcr {
  constructor({ langs = 'eng', cachePath } = {}) { this.langs = langs; this.cachePath = cachePath; this.worker = null; }
  async init() {
    if (this.worker) return this.worker;
    const { createWorker } = await import('tesseract.js');
    const opts = this.cachePath ? { cachePath: this.cachePath } : {};
    this.worker = await createWorker(this.langs, 1, opts);
    return this.worker;
  }
  async recognize(bytes) {
    const w = await this.init();
    const { data } = await w.recognize(Buffer.isBuffer?.(bytes) ? bytes : (typeof Buffer !== 'undefined' ? Buffer.from(bytes) : new Blob([bytes])));
    return { text: data.text || '', confidence: data.confidence ?? 0, words: data.words?.map((x) => ({ t: x.text, c: x.confidence })) || [] };
  }
  async terminate() { await this.worker?.terminate(); this.worker = null; }
}

export class FakeOcr {
  constructor(result = { text: 'نص OCR وهمي للاختبار', confidence: 90 }) { this.result = result; this.calls = 0; }
  async recognize() { this.calls++; return typeof this.result === 'function' ? this.result(this.calls) : this.result; }
}
