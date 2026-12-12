import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { cpus, platform, release, arch } from 'node:os';
import { dirname, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { parseArgs, type ParseArgsConfig } from 'node:util';

export function options(extra: NonNullable<ParseArgsConfig['options']>, help: string) {
  const { values } = parseArgs({ options: {
    samples: { type: 'string', default: '20' },
    warmup: { type: 'string', default: '5' },
    output: { type: 'string' },
    label: { type: 'string', default: 'local benchmark' },
    help: { type: 'boolean', short: 'h' },
    ...extra,
  } });
  if (values.help) {
    console.log(`${help}\nCommon: --samples N --warmup N --label TEXT --output FILE.json`);
    process.exit(0);
  }
  const { help: _help, ...stringValues } = values;
  return stringValues as Record<string, string | undefined>;
}

export function integerOption(value: string | undefined, name: string, min = 1, max = 100_000): number {
  const number = Number(value);
  if (!value?.trim() || !Number.isSafeInteger(number) || number < min || number > max) {
    throw new Error(`--${name} must be an integer from ${min} to ${max}.`);
  }
  return number;
}

export function summarize(values: number[]) {
  if (!values.length) return null;
  if (values.some(value => !Number.isFinite(value) || value < 0)) throw new Error('Invalid measurement.');
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return {
    count: sorted.length,
    min: sorted[0],
    median: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
    max: sorted[sorted.length - 1],
    mean: sorted.reduce((total, value) => total + value, 0) / sorted.length,
  };
}

export function megabytesPerSecond(bytes: number, milliseconds: number): number {
  if (!Number.isFinite(milliseconds) || milliseconds <= 0 || !Number.isFinite(bytes) || bytes <= 0) {
    throw new Error('Throughput needs positive bytes and elapsed time.');
  }
  return (bytes / 1_000_000) / (milliseconds / 1_000);
}

/** Each sample is a batch average; warmups and fixture creation are not samples. */
export function measureBatches(operation: () => number, samples: number, warmup: number, iterations: number) {
  let checksum = 0;
  for (let batch = 0; batch < warmup; batch++) {
    for (let i = 0; i < iterations; i++) checksum += operation();
  }
  const batchMs: number[] = [];
  for (let batch = 0; batch < samples; batch++) {
    const start = performance.now();
    for (let i = 0; i < iterations; i++) checksum += operation();
    batchMs.push(performance.now() - start);
  }
  return { batchMs, perOperationMs: batchMs.map(ms => ms / iterations), checksum };
}

function git(args: string[]) {
  try { return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch { return null; }
}

export async function saveReport(metric: string, label: string | undefined, details: object, output?: string) {
  const timestamp = new Date().toISOString();
  const status = git(['status', '--porcelain']);
  const report = {
    schemaVersion: 1, metric, timestamp, label,
    // For HTTP benchmarks this describes the collector, NOT the remote server.
    host: { node: process.version, platform: platform(), release: release(), arch: arch(), cpu: cpus()[0]?.model, logicalCpus: cpus().length },
    source: { commit: git(['rev-parse', 'HEAD']), dirty: status === null ? null : status.length > 0 },
    ...details,
  };
  const path = resolve(output ?? `benchmark-results/${metric}-${timestamp.replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}.json`);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
  console.log(`Report saved: ${path}`);
}

export function fail(error: unknown) {
  console.error(error instanceof Error ? error.message : 'Benchmark failed.');
  process.exitCode = 1;
}
