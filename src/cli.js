#!/usr/bin/env node
'use strict';
const fs = require('fs');
const { validate, schedule, summary, tierPlan, funnel } = require('./model');

function usage() {
  console.log(`launch-model <command> <config.json> [options]

Commands
  capacity   warm-up schedule and weekly send capacity
  tiers      the day each ICP tier is fully started, tier order = list order
  funnel     expected outcomes from the prospects you can start, using YOUR rates
  check      validate the config only

Options
  --days N   horizon in calendar days (default 30)
  --json     machine-readable output`);
}

function main(argv) {
  const args = argv.slice(2);
  const cmd = args[0];
  if (!cmd || cmd === '-h' || cmd === '--help') { usage(); return 0; }
  const file = args[1];
  if (!file) { console.error('config file required'); return 2; }
  const json = args.includes('--json');
  const di = args.indexOf('--days');
  const days = di >= 0 ? parseInt(args[di + 1], 10) : 30;
  if (!(days > 0)) { console.error('--days must be a positive integer'); return 2; }
  let cfg;
  try { cfg = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.error('cannot read config: ' + e.message); return 2; }
  const errs = validate(cfg);
  if (errs.length) { errs.forEach((e) => console.error('config: ' + e)); return 1; }
  if (cmd === 'check') { console.log('config ok'); return 0; }
  const rows = schedule(cfg, days);
  const sum = summary(cfg, rows);
  if (cmd === 'capacity') {
    if (json) { console.log(JSON.stringify({ summary: sum, days: rows }, null, 2)); return 0; }
    console.log(`${sum.mailboxes} mailboxes on ${cfg.domains} domains, cap ${cfg.daily_cap_per_mailbox}/mailbox/day`);
    console.log(`full capacity ${sum.full_capacity_per_day}/day reached on: ${sum.full_capacity_reached_on || 'not within ' + days + ' days'}`);
    sum.weeks.forEach((w) => console.log(`  week ${w.week}: ${w.emails} emails`));
    console.log(`total ${sum.total_emails} emails = about ${sum.prospects_startable} prospects started (${cfg.sequence_steps} emails each)`);
    return 0;
  }
  if (cmd === 'tiers') {
    if (!cfg.tiers) { console.error('config has no tiers'); return 1; }
    const plan = tierPlan(cfg, rows);
    if (json) { console.log(JSON.stringify(plan, null, 2)); return 0; }
    plan.forEach((t) => console.log(`${t.tier}: ${t.contacts} contacts, ${t.emails_needed} emails -> ` + (t.date ? `fully started by day ${t.started_by_day} (${t.date})` : `not within ${days} days`)));
    return 0;
  }
  if (cmd === 'funnel') {
    if (!cfg.rates) { console.error('config has no "rates": this tool ships no default conversion rates, supply your own'); return 1; }
    const f = funnel(sum.prospects_startable, cfg.rates);
    if (json) { console.log(JSON.stringify(f, null, 2)); return 0; }
    console.log(`Model over ${days} days with the rates in your config (not a forecast):`);
    f.forEach((s) => console.log(`  ${s.stage.padEnd(18)} ${String(s.count).padStart(8)}` + (s.rate !== undefined ? `  (x ${s.rate})` : '')));
    return 0;
  }
  usage();
  return 2;
}

process.exitCode = main(process.argv);
