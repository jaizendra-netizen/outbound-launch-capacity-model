# outbound-launch-capacity-model

How fast can an outbound motion go live when you start from nothing: no sending domains, no inboxes, no warmed reputation, no
scored list? This is a small model for the planning step. Give it your **domains, mailboxes, per-mailbox cap and warm-up ramp**, the
**number of emails in your sequence**, your **ICP tiers** in priority order and the **conversion rates you believe**, and it prints:

- a day-by-day send schedule (weekends skipped) and the day you reach full capacity;
- how many prospects the mailboxes can start in the horizon (each prospect uses one email per sequence step);
- the day each tier (Tier 1 first) is fully started;
- the expected replies, positive replies and meetings for those prospects from your own rates.

It ships **no default rates and no "safe" volume**. Every number comes from your config; the `funnel` command refuses to run without a
`rates` block. Output is a planning model, not a forecast. Node.js 18+, no dependencies.

The sequence of work it models (infrastructure first, then enrichment and ICP tiers, then signal-triggered sequences) follows the
steps in this write-up of a [30-day signal-based outbound launch](https://www.onegtmlab.dev/case-studies/zero-infrastructure-to-a-live-signal-based-outbound-motion-in-30-days-zero-sdr-hires).

## Use

```bash
node src/cli.js check examples/launch.json
node src/cli.js capacity examples/launch.json --days 30
node src/cli.js tiers examples/launch.json --days 60
node src/cli.js funnel examples/launch.json --json
```

```json
{
  "start_date": "2026-01-05",
  "domains": 3, "mailboxes_per_domain": 2, "daily_cap_per_mailbox": 30,
  "warmup_start": 5, "warmup_step": 5, "send_days": [1,2,3,4,5],
  "sequence_steps": 3,
  "tiers": [{ "name": "Tier 1 (1:1)", "contacts": 40 }],
  "rates": { "reply_rate": 0.04, "positive_share_of_replies": 0.3, "meeting_share_of_positive": 0.5 }
}
```

The example values are placeholders to show the shape. The ramp is linear (`warmup_start` plus `warmup_step` per send day, capped at
`daily_cap_per_mailbox`); use the limits your mail provider and your own deliverability checks support. `rates` is an ordered map: each
stage multiplies the previous count.

## Test

```bash
npm test
```

MIT licensed.
