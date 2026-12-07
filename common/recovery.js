(() => {
  const MAX_RETRIES = 5;
  const MAX_VISITS = MAX_RETRIES + 2;
  const DAY = 86400000;
  const terminal = job => ["complete", "attention", "cancelled"].includes(job.state);
  const stage = visits => visits === 1 ? "initial" : visits === MAX_VISITS ? "readd" : "retry";
  const session = () => ({ version: 2, id: crypto.randomUUID(), createdAt: Date.now(), jobs: [], pauseUntil: 0, paused: false });

  function missing(details, url) {
    if (details?.isRemoved) return [];
    const d = details || {};
    const fields = [];
    if (![...(Array.isArray(d.images) ? d.images : []), d.imageUrl].some(src => typeof src === "string" && /^https?:\/\//.test(src))) fields.push("photos");
    if (!(d.amenityCodes?.length || d.amenityNames?.length)) fields.push("amenities");
    const period = globalThis.WhereModel.periodFromUrl(url || d.url) || d.bookingPeriod;
    const issue = d.priceIssue;
    const priceBlocked = !!(issue && period && issue.checkin === period.checkin && issue.checkout === period.checkout);
    if (period && !(globalThis.WhereModel.parseAmount(d.price) > 0) && d.isUnavailable !== true && !priceBlocked) fields.push("price");
    return fields;
  }

  function select(state, now = Date.now()) {
    if (state.paused || state.pauseUntil > now) return null;
    return state.jobs.filter(job => !terminal(job) && job.state !== "running" && job.notBefore <= now)
      .sort((a, b) => a.visits - b.visits || a.notBefore - b.notBefore)[0] || null;
  }

  function start(job, now = Date.now()) {
    if (terminal(job) || job.visits >= MAX_VISITS) throw new Error("Refresh budget exhausted");
    job.visits++;
    job.phase = stage(job.visits);
    job.state = "running";
    job.token = crypto.randomUUID();
    job.startedAt = now;
    if (job.phase === "readd") job.best = null;
    return job;
  }

  function fail(job, reason, now = Date.now(), stop = false) {
    job.error = String(reason || "Incomplete property details").slice(0, 220);
    job.state = stop || job.visits >= MAX_VISITS ? "attention" : "waiting";
    job.notBefore = now + Math.min(60000, 3000 * 2 ** Math.max(0, job.visits - 1));
    return job;
  }

  function release(job) {
    if (job.state !== "running") return job;
    job.visits = Math.max(0, job.visits - 1);
    job.phase = job.visits ? stage(job.visits) : "initial";
    job.state = job.visits ? "waiting" : "queued";
    job.token = null;
    job.notBefore = 0;
    return job;
  }

  function progress(state) {
    const active = state.jobs.find(job => job.state === "running");
    return {
      sessionId: state.id,
      total: state.jobs.length,
      completed: state.jobs.filter(terminal).length,
      currentListingId: active?.listingId || null,
      queue: state.jobs.filter(job => !terminal(job)).map(job => job.listingId),
      phase: active?.phase || "waiting",
      retry: Math.min(MAX_RETRIES, Math.max(0, (active?.visits || 1) - 1)),
      pausedUntil: state.pauseUntil || 0,
      paused: !!state.paused,
      attention: state.jobs.filter(job => job.state === "attention").length
    };
  }

  function retryAfter(value, now = Date.now(), fallback = 15 * 60000) {
    if (value && /^\d+(?:\.\d+)?$/.test(String(value).trim())) return now + Math.max(1000, Number(value) * 1000);
    const date = Date.parse(value);
    return Number.isFinite(date) && date > now ? date : now + fallback;
  }

  globalThis.WhereRecovery = { MAX_RETRIES, MAX_VISITS, DAY, terminal, stage, session, missing, select, start, release, fail, progress, retryAfter };
})();