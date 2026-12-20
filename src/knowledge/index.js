// Knowledge-base module entry. See KnowledgeBase.js for the contract and docs/KNOWLEDGE.md for the plan.
export { KnowledgeBase, InMemoryKnowledgeBase, validateMetadata } from './KnowledgeBase.js';
export { ingesters, ingesterFor } from './ingesters.js';
export { knowledgeBases, documentMetadataFields, approvalStatuses } from '../config/knowledge.js';

// TODO (Phase 3, Supabase): SupabaseKnowledgeBase implements KnowledgeBase over
//   - table kb_documents (metadata columns = documentMetadataFields + kb_id, storage_path)
//   - table kb_chunks    (doc_id, locator, text, embedding vector)  → pgvector search
// and the `search-knowledge-base` tool (src/agents/tools.js) is flipped to 'live'
// only after retrieval is wired into server/agentHandler.js and tested.
