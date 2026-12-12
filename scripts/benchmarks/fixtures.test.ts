/** @jest-environment node */
import { validatePipelineGraph } from '@/lib/pipeline/validation';
import { buildScrubber } from '@/runner/stages/scrubber';
import { validationFixture, redactionFixture } from './fixtures';

it.each(['chain', 'branching'] as const)('uses a valid %s graph that exercises deploy approval checks', shape => {
  const { graphJson, configJson, environment } = validationFixture(5, shape);
  expect(graphJson.nodes).toHaveLength(5);
  expect(graphJson.edges).toHaveLength(shape === 'chain' ? 4 : 7);
  expect(validatePipelineGraph(graphJson, configJson, environment)).toEqual([]);
  graphJson.nodes[0].data.type = 'custom';
  configJson.s0.command = 'echo benchmark';
  expect(validatePipelineGraph(graphJson, configJson, environment).join(' ')).toContain('Approval');
});

it('has a byte-counted redaction workload with known output across split values', () => {
  const fixture = redactionFixture(3, 0.001, 7);
  const input = fixture.chunks.join('');
  expect(fixture.bytes).toBe(Buffer.byteLength(input));
  expect(fixture.bytes).toBeGreaterThanOrEqual(1000);
  expect(fixture.secretLength).toBeGreaterThan(7);
  const cursor = buildScrubber(fixture.secrets).cursor();
  const actual = fixture.chunks.map(chunk => cursor.push(chunk)).join('') + cursor.end();
  expect(actual).toBe(fixture.expected);
  expect(actual.match(/\*\*\*/g)).toHaveLength(fixture.occurrences);
});
