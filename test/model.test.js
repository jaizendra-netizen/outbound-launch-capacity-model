'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync, spawnSync } = require('node:child_process');
const path = require('node:path');
const { validate, schedule, summary, tierPlan, funnel, parseDate } = require('../src/model');

const base = () => JSON.parse(require('fs').readFileSync(path.join(__dirname, '..', 'examples', 'launch.json'), 'utf8'));

test('example config is valid', () => assert.deepStrictEqual(validate(base()), []));

test('validate catches bad input', () => {
  const c = base(); c.domains = 0; c.warmup_start = 99; c.rates.reply_rate = 2; c.send_days = [9];
  const e = validate(c).join('|');
  assert.match(e, /domains/); assert.match(e, /warmup_start/); assert.match(e, /rates.reply_rate/); assert.match(e, /send_days/);
});

test('2026-01-05 is a Monday and weekends send nothing', () => {
  const rows = schedule(base(), 14);
  assert.strictEqual(rows[0].weekday, 1);
  assert.strictEqual(rows[5].emails, 0); // Saturday
  assert.strictEqual(rows[6].emails, 0); // Sunday
  assert.strictEqual(rows[0].per_mailbox, 5);
  assert.strictEqual(rows[1].per_mailbox, 10);
});

test('ramp is capped at the daily cap', () => {
  const rows = schedule(base(), 30);
  assert.ok(rows.every((r) => r.per_mailbox <= 30));
  assert.strictEqual(Math.max(...rows.map((r) => r.per_mailbox)), 30);
});

test('summary reports full capacity day and totals', () => {
  const c = base(); const rows = schedule(c, 30); const s = summary(c, rows);
  assert.strictEqual(s.mailboxes, 6);
  assert.strictEqual(s.full_capacity_per_day, 180);
  assert.strictEqual(s.full_capacity_reached_on, rows.find((r) => r.per_mailbox === 30).date);
  assert.strictEqual(s.total_emails, rows.reduce((a, r) => a + r.emails, 0));
  assert.strictEqual(s.prospects_startable, Math.floor(s.total_emails / 3));
});

test('never reaching the cap yields null', () => {
  const c = base(); c.warmup_step = 1; const s = summary(c, schedule(c, 7));
  assert.strictEqual(s.full_capacity_reached_on, null);
});

test('tier plan is in list order and monotonic', () => {
  const c = base(); const rows = schedule(c, 60); const p = tierPlan(c, rows);
  assert.strictEqual(p.length, 3);
  assert.ok(p[0].started_by_day <= p[1].started_by_day && p[1].started_by_day <= p[2].started_by_day);
  assert.strictEqual(p[0].emails_needed, 120);
});

test('tier that does not fit the horizon reports null', () => {
  const c = base(); const p = tierPlan(c, schedule(c, 7));
  assert.strictEqual(p[2].date, null);
});

test('funnel multiplies the supplied rates in order', () => {
  const f = funnel(1000, { a: 0.1, b: 0.5 });
  assert.deepStrictEqual(f.map((x) => x.count), [1000, 100, 50]);
});

test('parseDate rejects bad dates', () => assert.throws(() => parseDate('05/01/2026')));

test('cli runs on the example and refuses missing rates', () => {
  const cli = path.join(__dirname, '..', 'src', 'cli.js');
  const ex = path.join(__dirname, '..', 'examples', 'launch.json');
  const out = execFileSync('node', [cli, 'capacity', ex, '--days', '30']).toString();
  assert.match(out, /full capacity 180\/day/);
  const j = JSON.parse(execFileSync('node', [cli, 'funnel', ex, '--json']).toString());
  assert.strictEqual(j[0].stage, 'prospects');
  const c = base(); delete c.rates;
  const tmp = path.join(require('os').tmpdir(), 'lm-norates.json');
  require('fs').writeFileSync(tmp, JSON.stringify(c));
  const r = spawnSync('node', [cli, 'funnel', tmp]);
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr.toString(), /supply your own/);
});
