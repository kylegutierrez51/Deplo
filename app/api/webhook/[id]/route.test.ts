/** @jest-environment node */
import { NextRequest } from 'next/server';
import { POST } from './route';
import { getWebhookById } from '@/lib/data/webhooks';
import { verifyWebhookSignature } from '@/lib/utils/crypto';
import { addWebhookEvent, updateWebhookEvent } from '@/lib/webhooks/webhook-events';
import { processDelivery } from '@/lib/webhooks/process-delivery';

jest.mock('@/lib/prisma');
jest.mock('@/lib/data/webhooks', () => ({ getWebhookById: jest.fn() }));
jest.mock('@/lib/utils/crypto', () => ({ decryptSecret: () => 'test', verifyWebhookSignature: jest.fn() }));
jest.mock('@/lib/webhooks/webhook-events', () => ({ addWebhookEvent: jest.fn(), updateWebhookEvent: jest.fn() }));
jest.mock('@/lib/webhooks/process-delivery', () => ({ processDelivery: jest.fn() }));

const originalTiming = process.env.DEPLO_BENCHMARK_TIMING;
let now: number;

beforeEach(() => {
  jest.resetAllMocks();
  process.env.DEPLO_BENCHMARK_TIMING = '1';
  now = 100;
  jest.spyOn(performance, 'now').mockImplementation(() => now);
  jest.mocked(getWebhookById).mockResolvedValue({ id: 'hook', isActive: true, pipelineId: 'pipeline' } as NonNullable<Awaited<ReturnType<typeof getWebhookById>>>);
  jest.mocked(verifyWebhookSignature).mockReturnValue(true);
  jest.mocked(addWebhookEvent).mockResolvedValue({ status: 'success', message: 'Added', webhookEventId: 'event' });
  jest.mocked(processDelivery).mockImplementation(async () => {
    now = 112.5;
    return { status: 'processed', reason: 'Started run', httpStatus: 200, runId: 'run' };
  });
  jest.mocked(updateWebhookEvent).mockImplementation(async () => {
    now = 900;
    return { status: 'success', message: 'Updated' };
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  if (originalTiming === undefined) delete process.env.DEPLO_BENCHMARK_TIMING;
  else process.env.DEPLO_BENCHMARK_TIMING = originalTiming;
});

function deliver(optIn = true) {
  const req = new NextRequest('http://localhost/api/webhook/hook', {
    method: 'POST', body: '{}',
    headers: { 'x-github-event': 'push', ...(optIn ? { 'x-deplo-benchmark': '1' } : {}) },
  });
  return POST(req, { params: Promise.resolve({ id: 'hook' }) });
}

it('reports handler-to-enqueue time, excluding event settlement, without changing the body', async () => {
  const response = await deliver();
  expect(response.headers.get('server-timing')).toBe('deplo_webhook_enqueue;dur=12.500');
  expect(await response.json()).toEqual({ message: 'Started run' });
  expect(response.status).toBe(200);
});

it('does not expose timing unless the server opts in', async () => {
  delete process.env.DEPLO_BENCHMARK_TIMING;
  expect((await deliver()).headers.has('server-timing')).toBe(false);
});

it('does not expose timing unless the request opts in', async () => {
  expect((await deliver(false)).headers.has('server-timing')).toBe(false);
});

it.each(['ignored', 'failed', 'processed'] as const)('does not count a %s outcome without a run as enqueue latency', async status => {
  jest.mocked(processDelivery).mockResolvedValue({ status, reason: 'No run', httpStatus: 200 });
  expect((await deliver()).headers.has('server-timing')).toBe(false);
});

it('rejects an invalid signature without reporting an enqueue', async () => {
  jest.mocked(verifyWebhookSignature).mockReturnValue(false);
  const response = await deliver();
  expect(response.status).toBe(401);
  expect(response.headers.has('server-timing')).toBe(false);
});
