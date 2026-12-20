# Knowledge bases (interfaces only)

**Status: designed, not populated.** Each discipline has an empty knowledge base id in `src/config/knowledge.js`
(`kb.structural`, `kb.mep`, …). Nothing has been ingested and no agent queries them yet
(`search-knowledge-base` is marked **planned** in `src/agents/tools.js`). Agents are told this and must not
invent standards, clauses or specifications.

## Document metadata (required on ingest)

`title, documentNumber, revision, discipline, project, source, approvalStatus`
with `approvalStatus ∈ draft | for-review | approved | superseded | unknown`
(`validateMetadata()` in `src/knowledge/KnowledgeBase.js`).

## Contract (`src/knowledge/KnowledgeBase.js`)

```
ingest({ metadata, chunks:[{ text, locator }] }) → { id }     chunks may be empty (metadata-only)
search(query, { limit }) → [{ docId, title, documentNumber, revision, approvalStatus, locator, text, score }]
get(docId) / list()      → metadata + contentAvailable
```

`locator` is the page / sheet / clause so a finding can cite **document + page or section**.
`InMemoryKnowledgeBase` implements it for tests; a `SupabaseKnowledgeBase` (tables `kb_documents`,
`kb_chunks` with pgvector) is the planned production implementation.

## Ingestion kinds (`src/knowledge/ingesters.js`)

| Kind | Status |
|---|---|
| Excel BOQ | text extraction already works for request attachments (`src/lib/office.js`) |
| PDF, scanned (OCR), specifications, codes, procedures, templates | **planned** — calling them throws, so nothing pretends to ingest |

## Evidence rules already enforced today (without a knowledge base)

- The server builds the document manifest (D1, D2…) from what really arrived with the request.
- A document counts as *reviewed* only if its content (image/PDF bytes or extracted text) was sent.
- A finding is **supported** only if it cites a manifest document whose content was available; otherwise the
  report marks it "⚠ غير مدعومة بدليل" and confidence is capped at *low* when nothing was readable.
- Citations of unknown documents are dropped and noted in the limitations.
