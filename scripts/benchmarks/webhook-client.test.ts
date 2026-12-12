/** @jest-environment node */
import { createHmac } from 'node:crypto';
import { parseWebhookConfig, postDelivery } from './webhook-client';

const config = {
  url: 'http://localhost:3000/api/webhook/benchmark', secret: 'synthetic-test-secret',
  event: 'push' as const, payload: { ref: 'refs/heads/main', after: 'a'.repeat(40), deleted: false },
  serverDescription: 'Local production build, test Postgres and Redis, runner stopped',
};

afterEach(() => jest.restoreAllMocks());

it('measures the server duration and signs exactly the bytes sent', async () => {
  const deliveries: string[] = [];
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    const headers = new Headers(init?.headers);
    const expected = `sha256=${createHmac('sha256', config.secret).update(String(init?.body)).digest('hex')}`;
    expect(headers.get('x-hub-signature-256')).toBe(expected);
    expect(headers.get('x-deplo-benchmark')).toBe('1');
    expect(init?.redirect).toBe('error');
    deliveries.push(headers.get('x-github-delivery')!);
    return new Response('{"message":"Started run"}', { headers: { 'server-timing': 'deplo_webhook_enqueue;dur=12.345' } });
  });
  expect(await postDelivery(config, 1000)).toEqual({ ok: true, serverMs: 12.345 });
  expect(await postDelivery(config, 1000)).toEqual({ ok: true, serverMs: 12.345 });
  expect(new Set(deliveries).size).toBe(2);
});

it('does not mistake HTTP 200 from an ignored event for a successful enqueue', async () => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
  expect(await postDelivery(config, 1000)).toMatchObject({ ok: false, status: 200 });
});

it('does not expose response bodies or transport error details in failure reports', async () => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(config.secret, { status: 503 }));
  const result = await postDelivery(config, 1000);
  expect(result).toMatchObject({ ok: false, status: 503 });
  expect(JSON.stringify(result)).not.toContain(config.secret);
  jest.mocked(fetch).mockRejectedValue(new Error(config.secret));
  expect(JSON.stringify(await postDelivery(config, 1000))).not.toContain(config.secret);
});

it.each(['deplo_webhook_enqueue;dur=NaN', 'deplo_webhook_enqueue;dur=-4', 'unrelated;dur=12'])('rejects unusable timing %s', async header => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { headers: { 'server-timing': header } }));
  expect(await postDelivery(config, 1000)).toMatchObject({ ok: false });
});

it('rejects placeholder configs and invalid commit payloads before sending any requests', () => {
  expect(() => parseWebhookConfig({ ...config, secret: 'REPLACE_WITH_WEBHOOK_SECRET' })).toThrow();
  expect(() => parseWebhookConfig({ ...config, payload: { ...config.payload, after: 'not-a-sha' } })).toThrow();
  expect(() => parseWebhookConfig({ ...config, url: 'https://example.com/not-a-webhook' })).toThrow();
  expect(parseWebhookConfig(config)).toEqual(config);
});
