import { createHash } from 'node:crypto';
import type { ConfigJson, GraphJson } from '@/lib/types';

export function validationFixture(stages: number, shape: 'chain' | 'branching') {
  const graphJson: GraphJson = {
    nodes: Array.from({ length: stages }, (_, i) => ({
      id: `s${i}`, position: { x: i * 100, y: 0 },
      data: { name: `Stage ${i}`, type: i === 0 ? 'approval' : i === stages - 1 ? 'deploy' : 'custom' },
    })),
    edges: [],
  };
  // The chain makes every stage reachable from the approval. Extra forward edges
  // create fan-out/fan-in, without cycles, bypasses around approval, or duplicates.
  for (let i = 1; i < stages; i++) {
    graphJson.edges.push({ id: `e${i}`, source: `s${i - 1}`, target: `s${i}` });
    if (shape === 'branching' && i > 1) {
      graphJson.edges.push({ id: `skip${i}`, source: `s${i - 2}`, target: `s${i}` });
    }
  }
  const configJson: ConfigJson = Object.fromEntries(graphJson.nodes.map(node => [node.id, {
    command: node.data.type === 'approval' ? null : 'echo benchmark',
    timeout: null, retries: null, env_vars: [], secrets: {},
  }]));
  return { graphJson, configJson, environment: { requireApproval: true } };
}

/** Deterministic ASCII logs: characters equal UTF-8 bytes, so chunk sizes are exact. */
export function redactionFixture(patternCount: number, megabytes: number, chunkBytes: number) {
  const secrets = Array.from({ length: patternCount }, (_, i) =>
    `bench_${createHash('sha256').update(`deplo-benchmark-${i}`).digest('hex').slice(0, 24)}`);
  const line = (secret: string) => `INFO build completed; token=${secret}; status=ok\n`;
  const block = secrets.map(line).join('');
  const expectedBlock = secrets.map(() => line('***')).join('');
  const repeats = Math.ceil(megabytes * 1_000_000 / Buffer.byteLength(block));
  const input = block.repeat(repeats);
  const expected = expectedBlock.repeat(repeats);
  const chunks: string[] = [];
  for (let offset = 0; offset < input.length; offset += chunkBytes) chunks.push(input.slice(offset, offset + chunkBytes));
  return { secrets, chunks, expected, bytes: Buffer.byteLength(input), occurrences: repeats * patternCount, secretLength: secrets[0].length };
}
