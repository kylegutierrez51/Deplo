import assert from 'node:assert/strict';
import { validatePipelineGraph } from '@/lib/pipeline/validation';
import { fail, integerOption, measureBatches, options, saveReport, summarize } from './common';
import { validationFixture } from './fixtures';

// warmup - run n unmeasured batch first
// samples - record n measured batches
// iterations - call the function (validator() here) twice per batch
async function main() {
  const args = options({
    stages: { type: 'string', default: '100' },
    shape: { type: 'string', default: 'branching' },
    iterations: { type: 'string', default: '100' },
  }, 'Full graph validation: npm run bench:validation -- --stages 100 --shape branching');
  const stages = integerOption(args.stages, 'stages', 3, 10_000);
  const samples = integerOption(args.samples, 'samples');
  const warmup = integerOption(args.warmup, 'warmup', 0);
  const iterations = integerOption(args.iterations, 'iterations', 1, 100_000);
  if (args.shape !== 'chain' && args.shape !== 'branching') throw new Error('--shape must be chain or branching.');
  const { graphJson, configJson, environment } = validationFixture(stages, args.shape);
  const validate = () => validatePipelineGraph(graphJson, configJson, environment);
  assert.deepEqual(validate(), [], 'The benchmark fixture must pass every validation check.');
  const result = measureBatches(() => validate().length, samples, warmup, iterations);
  assert.equal(result.checksum, 0, 'Validation unexpectedly returned errors.');
  const summaryMs = summarize(result.perOperationMs)!;
  await saveReport('validation', args.label, {
    boundary: 'validatePipelineGraph only; full validation including approval ancestry; fixture construction excluded',
    workload: { stages, edges: graphJson.edges.length, shape: args.shape, requireApproval: true, approvalStages: 1, deployStages: 1 },
    settings: { samples, warmupBatches: warmup, iterationsPerBatch: iterations, measuredValidations: samples * iterations },
    sampleUnit: 'ms per validation, averaged within each batch',
    summaryMs, rawBatchMs: result.batchMs, rawMsPerValidation: result.perOperationMs,
  }, args.output);
  console.log(`${stages} stages / ${graphJson.edges.length} edges: ${summaryMs.median.toFixed(4)} ms median batch average per validation.`);
}

main().catch(fail);
