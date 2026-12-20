# Phase 6 — intelligence layer (status)

All modules are **transparent logic over data that actually exists**. With today's data (a handful of demo tasks held in the
browser) most of them correctly answer "insufficient data". They become useful only once tasks, issues and approved documents
accumulate in a database.

| Feature | Status | Where |
|---|---|---|
| Small-sample guards (every rate shows n; null ≠ 0) | IMPLEMENTED AND TESTED | `src/intelligence/stats.js` |
| Knowledge search over **approved** documents only, project-isolated, with citations, lessons kept separate | IMPLEMENTED AND TESTED | `knowledge.js` (reuses Phase-3 store). Search is BM25 keyword — **semantic/embedding search NOT IMPLEMENTED** |
| Issue register, AI-suggested classification, human confirm/correct/reject, no auto-close | IMPLEMENTED AND TESTED | `issues.js` (suggester is rule-based keywords, not a model) |
| Recurring-pattern detection with weak-signal handling | IMPLEMENTED AND TESTED · REQUIRES HISTORICAL DATA | `issues.js` |
| Agent scorecards (no ranking, no overall score, n beside every %) | IMPLEMENTED AND TESTED · REQUIRES HISTORICAL DATA | `scorecard.js` |
| Proposed instruction-change workflow (admin approval, staging result, authorization, caller-supplied apply) | IMPLEMENTED AND TESTED | `instructionChanges.js` — never edits production instructions itself |
| Risk register (AI suggests, human confirms, evidence mandatory, never "safe/unsafe") | IMPLEMENTED AND TESTED | `risk.js` |
| Predictive baselines (median/p80, refuses below 8 observations, compares with actuals) | IMPLEMENTED AND TESTED · REQUIRES HISTORICAL DATA | `predict.js` — **no machine learning** |
| Cross-project comparison with access control; management aggregates | IMPLEMENTED AND TESTED | `crossProject.js` |
| Recommendations (evidence required; humans decide; decisions never execute) | IMPLEMENTED AND TESTED | `recommendations.js` |
| Lessons learned workflow DRAFT→…→INDEXED | IMPLEMENTED AND TESTED | `lessons.js` |
| Reports: CSV (formula-injection guard) and Excel with period/source/filters/limitations/approval | IMPLEMENTED AND TESTED | `reports.js`. **PDF versions of these reports: NOT IMPLEMENTED** (use the print path of Phase 4) |
| Dashboard: engineering metrics, AI usage, scorecards, notifications (live from state) | IMPLEMENTED BUT NOT VERIFIED visually in a real browser session with live data | `src/ui/OpsDashboard.jsx` |
| UI pages for risk register, issues, lessons, recommendations, cross-project, knowledge search | **NOT IMPLEMENTED** (logic only) | |
| Cost/schedule intelligence dashboards from real project data | **REQUIRES HISTORICAL DATA** | no cost/schedule history is stored anywhere yet |
| Persisting any of this (all registers are in-memory) | **NOT IMPLEMENTED** | needs the Phase-5 database |
| Training any model on company data | **Not done and not planned** — nothing is sent anywhere except the normal agent calls |
