// Browser singleton for the document library + the hook that lets live agents read it.
// Vite-only imports (worker URL) live here so the rest of src/documents stays Node-testable.
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { LibraryService } from './service.js';
import { configurePdfWorker } from './processors/pdf.js';
import { TesseractOcr } from './processors/ocr.js';
import { projects } from '../config/demo.js';

configurePdfWorker(workerUrl);

export const library = new LibraryService({
  // OCR downloads language data on first use (needs network); only runs when a page/image has no text layer.
  ocr: new TesseractOcr({ langs: 'eng+ara' }),
  knownProjectCodes: projects.map((p) => p.code),
  makeUrl: (bytes, type) => URL.createObjectURL(new Blob([bytes], { type })),
});
