// ─────────────────────────────────────────────────────────────
// Background job queue (Phase 5): job status, dedupe, retry limits, per-attempt timeout, history, recovery.
// In-process and serializable on purpose — the SAME contract can be backed by a database table
// (supabase/drafts/…jobs) + a worker (Vercel cron / queue / n8n) without changing callers.
//   enqueue({ type, key, payload }) → job   (same `key` while queued/running → returns the existing job: no duplicates)
//   registerHandler(type, async (payload, ctx) => result)
//   drain() runs queued jobs;  snapshot()/restore(snap) give recovery after a restart:
//   jobs that were 'running' when the process died come back as 'queued' with an 'interrupted' history entry.
// ─────────────────────────────────────────────────────────────
export const JOB_STATUS = ['queued', 'running', 'succeeded', 'failed', 'cancelled'];

export class JobQueue {
  constructor({ maxAttempts = 3, timeoutMs = 60000, now = () => Date.now(), backoffMs = 0 } = {}) {
    this.maxAttempts = maxAttempts; this.timeoutMs = timeoutMs; this.now = now; this.backoffMs = backoffMs;
    this.jobs = new Map(); this.handlers = new Map(); this.seq = 0;
  }

  registerHandler(type, fn) { this.handlers.set(type, fn); }

  enqueue({ type, key = null, payload = {}, maxAttempts = this.maxAttempts }) {
    if (!type) throw new Error('نوع المهمة الخلفية مطلوب');
    if (key) {
      const dup = [...this.jobs.values()].find((j) => j.key === key && (j.status === 'queued' || j.status === 'running'));
      if (dup) return { ...dup, duplicate: true };
    }
    const job = { id: `job-${++this.seq}`, type, key, payload, status: 'queued', attempts: 0, maxAttempts, error: null, result: null, createdAt: this.now(), updatedAt: this.now(), history: [] };
    this.log(job, 'queued'); this.jobs.set(job.id, job);
    return job;
  }

  log(job, event, detail = null) { job.history.push(Object.freeze({ at: this.now(), event, detail })); job.updatedAt = this.now(); }
  get(id) { return this.jobs.get(id) || null; }
  list(filter = {}) { return [...this.jobs.values()].filter((j) => (!filter.status || j.status === filter.status) && (!filter.type || j.type === filter.type)); }

  cancel(id) {
    const j = this.get(id); if (!j) return false;
    if (j.status !== 'queued') return false; // a running attempt cannot be torn down safely here
    j.status = 'cancelled'; this.log(j, 'cancelled'); return true;
  }

  async runJob(job) {
    const h = this.handlers.get(job.type);
    job.status = 'running'; job.attempts += 1; this.log(job, 'started', { attempt: job.attempts });
    try {
      if (!h) throw Object.assign(new Error(`لا معالج للنوع «${job.type}»`), { fatal: true });
      let timer;
      const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(Object.assign(new Error('انتهت مهلة المهمة الخلفية'), { code: 'timeout' })), this.timeoutMs); });
      try { job.result = await Promise.race([h(job.payload, { jobId: job.id, attempt: job.attempts }), timeout]); } finally { clearTimeout(timer); }
      job.status = 'succeeded'; job.error = null; this.log(job, 'succeeded');
    } catch (e) {
      // error text only — never the payload (it may hold document content)
      job.error = { message: e.message, code: e.code || 'error' };
      if (e.fatal || job.attempts >= job.maxAttempts) { job.status = 'failed'; this.log(job, 'failed', job.error); }
      else { job.status = 'queued'; this.log(job, 'retry-scheduled', { attempt: job.attempts, error: job.error }); }
    }
    return job;
  }

  /** Run every queued job (sequentially). Returns when nothing runnable is left. */
  async drain({ maxRounds = 1000 } = {}) {
    for (let i = 0; i < maxRounds; i++) {
      const next = [...this.jobs.values()].find((j) => j.status === 'queued');
      if (!next) break;
      await this.runJob(next);
    }
    return this.list();
  }

  snapshot() { return JSON.stringify({ seq: this.seq, jobs: [...this.jobs.values()] }); }

  restore(json) {
    const data = JSON.parse(json); this.seq = data.seq || 0; this.jobs.clear();
    for (const j of data.jobs || []) {
      if (j.status === 'running') { j.status = 'queued'; this.log(j, 'interrupted', { reason: 'restart' }); }
      this.jobs.set(j.id, j);
    }
    return this.list({ status: 'queued' }).length;
  }

  stats() {
    const by = Object.fromEntries(JOB_STATUS.map((s) => [s, 0])); for (const j of this.jobs.values()) by[j.status]++;
    return { total: this.jobs.size, ...by };
  }
}
