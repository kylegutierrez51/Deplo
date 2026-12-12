import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { fail, integerOption, options, saveReport, summarize } from './common';
import { parseWebhookConfig, postDelivery, type DeliverySample } from './webhook-client';

async function main() {
  const args = options({
    config: { type: 'string', default: '.env.benchmark.json' },
    samples: { type: 'string', default: '50' },
    'timeout-ms': { type: 'string', default: '10000' },
    'delay-ms': { type: 'string', default: '100' },
  }, 'Real signed webhook deliveries: npm run bench:webhook -- --config .env.benchmark.json');
  const samples = integerOption(args.samples, 'samples', 1, 1000);
  const warmup = integerOption(args.warmup, 'warmup', 1, 100);
  const timeoutMs = integerOption(args['timeout-ms'], 'timeout-ms', 1000, 120_000);
  const delayMs = integerOption(args['delay-ms'], 'delay-ms', 0, 60_000);
  let input: unknown;
  try { input = JSON.parse(await readFile(args.config!, 'utf8')); }
  catch { throw new Error('Cannot read benchmark JSON config. Copy scripts/benchmarks/webhook.example.json to .env.benchmark.json and fill it in.'); }
  const config = parseWebhookConfig(input);
  console.log(`Sending ${warmup} warm-up and ${samples} measured deliveries sequentially. Each successful request creates and enqueues a REAL run.`);
  const attempts: { phase: 'warmup' | 'measured', index: number, result: DeliverySample }[] = [];
  for (let i = 0; i < warmup + samples; i++) {
    const phase = i < warmup ? 'warmup' : 'measured';
    const result = await postDelivery(config, timeoutMs);
    attempts.push({ phase, index: phase === 'warmup' ? i + 1 : i - warmup + 1, result });
    if (!result.ok) console.error(`${phase} delivery failed: ${result.error}`);
    // A bad config should fail one warmup, not create dozens of ignored events.
    if (phase === 'warmup' && !result.ok) break;
    if (i + 1 < warmup + samples) await delay(delayMs);
  }
  const measured = attempts.filter(attempt => attempt.phase === 'measured');
  const durations = measured.flatMap(({ result }) => result.ok ? [result.serverMs] : []);
  const failures = attempts.filter(attempt => !attempt.result.ok).length;
  const complete = failures === 0 && measured.length === samples;
  const summaryMs = summarize(durations);
  await saveReport('webhook', args.label, {
    boundary: 'server handler entry through successful processDelivery enqueue; excludes network, proxy, settlement, checkout and stage execution',
    server: { origin: new URL(config.url).origin, description: config.serverDescription },
    hostRole: 'HTTP collector; host metadata does not describe the server unless co-located',
    workload: { event: config.event, payloadBytes: Buffer.byteLength(JSON.stringify(config.payload)), concurrency: 1 },
    settings: { requestedSamples: samples, warmupRequests: warmup, timeoutMs, delayMs },
    complete, totalAttempted: attempts.length, failedAttempts: failures, measuredAttempts: measured.length,
    measuredSuccesses: durations.length, summaryMs, rawMs: durations, attempts,
    interpretation: 'Summary describes successful measured enqueues only. Require complete=true for a clean benchmark; report failures separately.',
  }, args.output);
  if (summaryMs) console.log(`${durations.length}/${samples} measured successes: ${summaryMs.median.toFixed(3)} ms median webhook-to-enqueue.`);
  if (!complete) throw new Error('Benchmark incomplete or failed. Report saved; do not present its success-only median as a clean result.');
}

main().catch(fail);
