'use strict';
// Pure functions. No I/O, no dependencies.

const REQUIRED = ['domains', 'mailboxes_per_domain', 'daily_cap_per_mailbox', 'warmup_start', 'warmup_step', 'sequence_steps'];

function validate(cfg) {
  const errs = [];
  for (const k of REQUIRED) {
    if (typeof cfg[k] !== 'number' || !(cfg[k] > 0)) errs.push(`${k} must be a positive number`);
  }
  if (cfg.warmup_start > cfg.daily_cap_per_mailbox) errs.push('warmup_start cannot exceed daily_cap_per_mailbox');
  const days = cfg.send_days || [1, 2, 3, 4, 5];
  if (!Array.isArray(days) || !days.length || days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
    errs.push('send_days must be a list of weekday numbers 0 (Sunday) to 6 (Saturday)');
  }
  if (cfg.tiers) {
    if (!Array.isArray(cfg.tiers)) errs.push('tiers must be a list');
    else cfg.tiers.forEach((t, i) => {
      if (!t.name) errs.push(`tiers[${i}] needs a name`);
      if (typeof t.contacts !== 'number' || t.contacts < 0) errs.push(`tiers[${i}].contacts must be a number >= 0`);
    });
  }
  if (cfg.rates) {
    for (const [k, v] of Object.entries(cfg.rates)) {
      if (typeof v !== 'number' || v < 0 || v > 1) errs.push(`rates.${k} must be between 0 and 1`);
    }
  }
  return errs;
}

function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  if (!m) throw new Error('start_date must be YYYY-MM-DD');
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
}

const iso = (d) => d.toISOString().slice(0, 10);

/** One row per calendar day: how many emails the mailboxes may send under the warm-up ramp. */
function schedule(cfg, days) {
  const sendDays = cfg.send_days || [1, 2, 3, 4, 5];
  const mailboxes = cfg.domains * cfg.mailboxes_per_domain;
  const start = parseDate(cfg.start_date);
  const rows = [];
  let sendDayNo = 0;
  let cumulative = 0;
  for (let i = 0; i < days; i++) {
    const d = new Date(start.getTime() + i * 86400000);
    const sends = sendDays.includes(d.getUTCDay());
    let perMailbox = 0;
    if (sends) {
      sendDayNo += 1;
      perMailbox = Math.min(cfg.daily_cap_per_mailbox, cfg.warmup_start + cfg.warmup_step * (sendDayNo - 1));
    }
    const emails = perMailbox * mailboxes;
    cumulative += emails;
    rows.push({ day: i + 1, date: iso(d), weekday: d.getUTCDay(), send_day: sends, per_mailbox: perMailbox, emails, cumulative_emails: cumulative });
  }
  return rows;
}

function summary(cfg, rows) {
  const mailboxes = cfg.domains * cfg.mailboxes_per_domain;
  const full = rows.find((r) => r.per_mailbox === cfg.daily_cap_per_mailbox);
  const weeks = [];
  for (let i = 0; i < rows.length; i += 7) {
    const slice = rows.slice(i, i + 7);
    weeks.push({ week: i / 7 + 1, emails: slice.reduce((a, r) => a + r.emails, 0) });
  }
  const total = rows.length ? rows[rows.length - 1].cumulative_emails : 0;
  return {
    mailboxes,
    full_capacity_per_day: mailboxes * cfg.daily_cap_per_mailbox,
    full_capacity_reached_on: full ? full.date : null,
    total_emails: total,
    prospects_startable: Math.floor(total / cfg.sequence_steps),
    weeks,
  };
}

/** Work through tiers in order; each prospect uses sequence_steps emails. Returns the day each tier is fully started. */
function tierPlan(cfg, rows) {
  const tiers = cfg.tiers || [];
  const out = [];
  let budget = 0; // emails available so far
  let used = 0;
  let idx = 0;
  for (const t of tiers) {
    const need = t.contacts * cfg.sequence_steps;
    used += need;
    while (idx < rows.length && rows[idx].cumulative_emails < used) idx++;
    out.push({
      tier: t.name,
      contacts: t.contacts,
      emails_needed: need,
      started_by_day: idx < rows.length ? rows[idx].day : null,
      date: idx < rows.length ? rows[idx].date : null,
    });
  }
  return out;
}

/** Expected outcomes for N prospects with rates YOU supply. A model, not a forecast. */
function funnel(prospects, rates) {
  const stages = Object.entries(rates);
  let count = prospects;
  const out = [{ stage: 'prospects', count: prospects }];
  for (const [name, r] of stages) {
    count = count * r;
    out.push({ stage: name, rate: r, count: Math.round(count * 100) / 100 });
  }
  return out;
}

module.exports = { validate, schedule, summary, tierPlan, funnel, parseDate };
