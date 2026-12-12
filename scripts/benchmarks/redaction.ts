import assert from 'node:assert/strict';
import { buildScrubber } from '@/runner/stages/scrubber';
import { fail, integerOption, measureBatches, megabytesPerSecond, options, saveReport, summarize } from './common';
import { redactionFixture } from './fixtures';

async function main() {
  const args = options({
    patterns: { type: 'string', default: '100' },
    mb: { type: 'string', default: '10' },
    'chunk-bytes': { type: 'string', default: '4096' },
    warmup: { type: 'string', default: '3' },
  }, 'Secret redaction: npm run bench:redaction -- --patterns 100 --mb 10 --chunk-bytes 4096');
  const patterns = integerOption(args.patterns, 'patterns', 1, 10_000);
  const mb = integerOption(args.mb, 'mb', 1, 100);
  const chunkBytes = integerOption(args['chunk-bytes'], 'chunk-bytes', 1, 1_000_000);
  const samples = integerOption(args.samples, 'samples');
  const warmup = integerOption(args.warmup, 'warmup', 0);
  const fixture = redactionFixture(patterns, mb, chunkBytes);
  const scrubber = buildScrubber(fixture.secrets);
  // Verify the complete output, not only absence of a secret (which could pass if
  // the implementation dropped all output). Assertions are outside the timer.
  const check = scrubber.cursor();
  assert.equal(fixture.chunks.map(chunk => check.push(chunk)).join('') + check.end(), fixture.expected);
  const operation = () => {
    const cursor = scrubber.cursor();
    let outputCharacters = 0;
    for (const chunk of fixture.chunks) outputCharacters += cursor.push(chunk).length;
    return outputCharacters + cursor.end().length;
  };
  const result = measureBatches(operation, samples, warmup, 1);
  assert.equal(result.checksum, fixture.expected.length * (samples + warmup), 'Output length changed during measurement.');
  const rates = result.batchMs.map(ms => megabytesPerSecond(fixture.bytes, ms));
  const summaryMBps = summarize(rates)!;
  await saveReport('redaction', args.label, {
    boundary: 'cursor creation, push over every chunk, and end; matcher construction, fixture generation, assertions, I/O excluded',
    workload: { patterns, secretLength: fixture.secretLength, encoding: 'ASCII/UTF-8', inputBytes: fixture.bytes, chunkBytes, chunks: fixture.chunks.length, secretOccurrences: fixture.occurrences },
    settings: { samples, warmupPasses: warmup },
    units: { throughput: 'decimal MB/s (1 MB = 1,000,000 input bytes)', duration: 'ms per complete input pass' },
    summaryMBps, summaryMs: summarize(result.batchMs), rawMs: result.batchMs, rawMBps: rates,
  }, args.output);
  console.log(`${patterns} patterns: ${summaryMBps.median.toFixed(2)} MB/s median redaction throughput.`);
}

main().catch(fail);
