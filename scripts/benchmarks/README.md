# Resume benchmarks

Run from the repository root. No new packages are needed: the commands use the
installed `tsx` and the real application functions. Every successful command saves
a timestamped JSON report in `benchmark-results/` (gitignored), including raw
samples, workload, warm-up settings, median, p95, runtime, CPU, and Git revision.
The source `dirty` flag includes uncommitted/untracked code. For HTTP benchmarks,
the Git revision describes the collector checkout; record a remote server's
deployed revision in `serverDescription`. Keep the report with the source
revision you measured; results are not proof of production capacity.

On Windows, if PowerShell blocks `npm.ps1`/`npx.ps1`, use `npm.cmd`/`npx.cmd`
in the commands below. No execution-policy change is needed.

All numbers below are **workload settings or placeholders, not measured results**.

## 1. Graph validation (milliseconds)

```powershell
npm run bench:validation
npm run bench:validation -- --stages 1000 --shape branching --samples 30 --iterations 100
npm run bench:validation -- --stages 1000 --shape chain --samples 30 --iterations 100
```

Defaults: 100 stages, a branching DAG, 5 warm-up batches, 20 measured batches,
100 validations per batch. Each sample is the elapsed batch time divided by the
number of validations. The report's `summaryMs.median` is the **median batch
average per validation**, not the median of individually timed calls. Likewise,
p95 is a percentile of batch averages, not single-request tail latency.

The generated graph has an initial approval, a final deploy, and valid commands.
Approval requirements are enabled. The chain has N-1 edges; the branching graph
adds forward skip edges, for 2N-3 edges. Both are deterministic and exercise the
full validator, including approval ancestry. Graph shape and deploy count matter:
these results do not establish worst-case latency for every graph of that size.

Timing includes `validatePipelineGraph()`, with a small loop/checksum overhead.
It excludes fixture creation, database/network access, React rendering, and
assertions. It measures full validation, **not Kahn's algorithm in isolation**.
Correctness is checked outside the timed region and an unexpected error fails
the benchmark. No stage commands are executed.

Use `--stages`, `--shape chain|branching`, `--iterations`, `--samples`, and `--warmup`
to change the workload. Keep your computer otherwise idle; do not run benchmarks
alongside tests, builds, or one another. Repeat a workload in fresh processes and
keep every report rather than selecting only the fastest run.

## 2. Secret redaction (MB/s)

```powershell
npm run bench:redaction
npm run bench:redaction -- --patterns 100 --mb 10 --chunk-bytes 4096 --samples 30
npm run bench:redaction -- --patterns 100 --mb 10 --chunk-bytes 127 --samples 30
```

Defaults: 100 deterministic synthetic secrets of 30 ASCII characters each,
at least 10 decimal MB of ASCII log input, 4096-byte chunks, 3 warm-up passes,
20 measured passes. Each generated line contains one secret. The input repeats
a complete block containing every secret; its exact byte count is in the report.
Changing chunk sizes changes how values cross boundaries. A size of 127 also
exercises awkward splits; do not present results as independent of chunk size.

`summaryMBps.median` is median throughput across measured passes:

```text
MB/s = (inputBytes / 1,000,000) / (elapsedMs / 1,000)
```

Timing includes cursor creation, processing every chunk, the final `end()` flush,
and consuming output lengths. It excludes automaton construction, fixture
generation, correctness assertions, console output, PostgreSQL, and UI rendering.
The entire redacted output is compared with a known expected result before timing.
The combined output length is checked after all warm-up and measured passes. This is a
synthetic redactor microbenchmark, not overall log-ingestion throughput. The
report's throughput p95 is a high-throughput percentile, not a latency guarantee.

Use `--patterns`, `--mb` (integer, decimal MB), `--chunk-bytes`, `--samples`, and
`--warmup` to change the workload. Small chunks cause many more calls and allocations;
use small input sizes when experimenting with one-byte chunks.

## 3. Webhook handler to enqueue (milliseconds)

This one uses real HTTP requests, PostgreSQL and Redis. It needs a running Deplo
server and a dedicated test pipeline/webhook. It creates real runs, webhook events,
and audit records, including during warm-up. It does not delete data afterward.

### Prepare the server and test pipeline

1. Use a test instance/database and Redis. Create a dedicated pipeline, save a
   valid definition with a harmless command such as `echo benchmark`, and leave
   its environment unset. Use no deployment commands or production credentials.
2. Set its repository URL to a repository you can fetch, and choose a real commit
   SHA from that repository. GitHub's push payload `after` or a same-repository
   PR's `head.sha` supplies this value. Runs will pin that commit for checkout.
3. Create an active GitHub webhook in Deplo for that pipeline, subscribed to
   pushes and filtered to your selected branch. Retain the generated signing
   secret and `/api/webhook/<id>` URL. You can send these synthetic deliveries
   directly to localhost; GitHub and a public tunnel are not required.
4. Choose whether the runner will process runs during the benchmark. Enqueueing
   works with the runner stopped, but queued runs will execute when it starts.
   A running runner introduces genuine DB/CPU contention and checkout work.
   Record the choice in `serverDescription`; keep it consistent across comparisons.

In a PowerShell terminal, start a **production build** with timing enabled:

```powershell
$env:DEPLO_BENCHMARK_TIMING = '1'
npm run build
npm run start
```

The app loads its normal database, Redis, encryption and auth settings. Stop any
other server using port 3000 first, or use your chosen port in the config. Timing
is read at request time. If a process manager starts the server, set the flag in
that process's environment. The flag is not a credential.

### Prepare the collector config

In another terminal:

```powershell
Copy-Item scripts/benchmarks/webhook.example.json .env.benchmark.json
```

Edit `.env.benchmark.json`:

- Replace `url` and `secret` with the dedicated webhook's values. The URL points
  directly to Deplo, not to a smee relay or GitHub's webhook settings page.
- Set `payload.ref` to the selected branch (for example `refs/heads/main`).
- Replace `payload.after` with the real 40-character lowercase commit SHA.
- Replace `serverDescription` with server hardware, Node version, production
  build mode, deployed source revision, DB/Redis location, runner state, and
  pipeline stage/edge count.
  The automatically captured host metadata describes the **collector**; it cannot
  identify a remote server's hardware.

`.env.benchmark.json` is excluded by the existing `.env*` gitignore rule. It is a
JSON config, not a dotenv file. Do not commit it or paste the secret into command
arguments. Reports omit the secret, webhook ID, and payload.

### Collect

```powershell
# Small readiness check; still creates real runs.
npm run bench:webhook -- --samples 1 --warmup 1

# Main measurement: 5 warmups + 50 measured deliveries.
npm run bench:webhook -- --samples 50 --warmup 5 --label "local production build"
```

The script signs the exact JSON bytes using HMAC-SHA256, uses a unique delivery
ID per request, and sends sequential requests with a 100 ms pause between them.
It has a 10-second request timeout, does not retry automatically, and refuses
redirects. Options: `--config FILE`, `--samples`, `--warmup` (at least 1),
`--timeout-ms`, `--delay-ms`. A timeout does not cancel work already accepted by
the server; inspect events/runs before rerunning after an error.

The server only exposes `Server-Timing: deplo_webhook_enqueue;dur=...` when:

- `DEPLO_BENCHMARK_TIMING=1` is set on the **server**;
- the request sends `x-deplo-benchmark: 1` (the collector does this);
- delivery processing successfully created and enqueued a run.

The timer starts at handler entry and stops immediately after `processDelivery`
returns from enqueueing. It includes webhook lookup, body read, signature
verification, delivery/audit persistence, pipeline validation, run creation, and
the Redis enqueue. It excludes GitHub/network transit, Next.js proxy work before
handler entry, the final event-status write, response transmission, queue wait,
checkout and pipeline execution. The header reports milliseconds to 3 decimal
places; precision is not a claim that timings are stable to 0.001 ms.

Use `summaryMs.median` only from a report with **`complete: true`**. Failed or
ignored deliveries never become zero-duration successes. A failed warm-up stops
the benchmark; measured failures are retained and cause a nonzero exit after
saving the report. The median otherwise describes successful samples only.

If timing is missing: check the server flag/restart, active webhook, matching
branch, saved valid definition, reachable Redis, and that a proxy has not removed
the header. HTTP 401 usually means the signing secret differs. Read the Webhook
Events page and server logs for details; the collector deliberately omits bodies.

To measure PRs separately, set `event` to `pull_request` and replace `payload`:

```json
{
  "action": "synchronize",
  "repository": { "full_name": "OWNER/REPO" },
  "pull_request": {
    "head": {
      "sha": "REPLACE_WITH_REAL_40_CHARACTER_LOWERCASE_COMMIT_SHA",
      "ref": "feature/benchmark",
      "repo": { "full_name": "OWNER/REPO" }
    },
    "base": { "ref": "main" }
  }
}
```

Subscribe the webhook to pull requests; its branch filter applies to `base.ref`.
Use a same-repository PR: fork PRs are intentionally ignored. Keep push and PR
results separate instead of implying one workload measured both.

After collecting, stop the test server and remove its session flag before your
next normal start:

```powershell
Remove-Item Env:DEPLO_BENCHMARK_TIMING
```

Deactivate the dedicated webhook if finished. Queued test runs remain; cancel
them through Deplo before starting the runner if you do not want them executed.

## Reports and resume wording

All commands support `--help`, `--label "context"`, and `--output FILE.json`.
Explicit output files must not already exist, so earlier evidence is not
overwritten. Keep samples and setup details in the README/report you share; a
resume can use rounded values rather than all the timer's decimal places.

Use measured values only, preserving the context:

- Graph: "Validated [N]-stage, [E]-edge graphs in [T] ms per validation in local
  benchmarks" (README explains the median batch-average method).
- Webhooks: "Automated pipeline runs from GitHub pushes and pull requests to
  selected branches, with [T] ms median push webhook-to-enqueue latency in local
  benchmarks, automatic commit checkout, and delivery tracking and replay."
- Redaction: "Implemented Aho-Corasick secret redaction at [R] MB/s with [N]
  secret patterns in local benchmarks, masking values across output chunks."

These are three different measurements. A fast validator says nothing about
editor rendering at that graph size; redaction MB/s is not UI refresh speed;
webhook-to-enqueue is not time until checkout or pipeline completion.

## Focused verification

```powershell
npx jest --runTestsByPath 'app/api/webhook/[id]/route.test.ts' scripts/benchmarks/common.test.ts scripts/benchmarks/fixtures.test.ts scripts/benchmarks/webhook-client.test.ts --runInBand
```

The unit tests verify measurement boundaries, fixture correctness, statistics,
signatures, and failure handling. They do not substitute for a real webhook
benchmark against your server, database and Redis.
