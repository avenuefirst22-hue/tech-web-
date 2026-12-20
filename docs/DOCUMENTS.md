# Document intelligence (Phase 3)

Everything lives in `src/documents/` (pure, Node-testable) and is shown by `src/ui/DocumentLibrary.jsx`.

| Piece | File | Notes |
|---|---|---|
| File types / limits / text normalisation | `types.js` | single source of truth for supported types |
| Processors | `processors/{pdf,xlsx,docx,plain,image,cad,ocr,png}.js` | each returns `{ pages, tables, warnings }`; page/sheet/section numbers come from the file |
| Pipeline | `pipeline.js` | runs a processor, classifies, extracts metadata, raises flags, assigns a status |
| Classification / metadata | `classify.js`, `metadata.js` | rule-based and explainable; low confidence is reported, not hidden |
| Chunking | `chunker.js` | every chunk keeps a locator (`ص 3`, `ورقة «BOQ»، الصفوف 5–16`, `قسم «…»`) |
| Library + retrieval | `store.js` | BM25 over chunks; permission-filtered; project-isolated; audit trail |
| Permissions | `permissions.js` | project isolation, discipline collections, restricted docs, explicit assignment |
| Revisions | `compare.js` | text/cell diff, conflict detection |
| Report | `engineeringReport.js` | only cited, verifiable findings count as evidence |
| Agent context | `agentContext.js` | what a live agent is shown, retrieved *as that agent* |

## Supported / unsupported
* **Full:** PDF (text layer), scanned PDF and PNG/JPG (via OCR), DOCX, XLSX/XLSM, CSV, TXT/MD.
* **Partial (inventory only, no geometry or quantities):** IFC (text STEP), DXF (text).
* **Extension point (needs an external parser; nothing is read until one is registered):** DWG, RVT — `registerExternalParser('dwg', fn)` in `processors/cad.js`.
* **Not supported:** DOC/XLS (legacy binary), IFCZIP/IFCXML, binary DXF, password-protected PDFs, PPTX, drawings as vector geometry.

## Honest limits
* **OCR** uses tesseract.js. Language data is downloaded on first use (needs network). Accuracy on Arabic drawings is limited; every OCR page carries its confidence and weak OCR is flagged and capped at *low* evidence confidence.
* **PDF tables** are detected from text positions (heuristic) and labelled as such.
* **Excel formulas** are recorded, not recalculated; stored values are read.
* **Storage is in memory** (this browser tab). Persistence is Phase 5.
* **Semantic search** is not implemented: retrieval is keyword/BM25 with Arabic normalisation. Embeddings (pgvector) are the planned upgrade behind `DocumentStore.retrieve`.
* Prompt-injection phrases in documents are *flagged*; the prompt also tells the model to treat excerpts as data. This lowers risk; it does not eliminate it, which is why a human approves every deliverable.
