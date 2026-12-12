import { createHmac, randomUUID } from 'node:crypto';
import { z } from 'zod';

const configSchema = z.object({
  url: z.string().url(),
  secret: z.string().min(1),
  event: z.enum(['push', 'pull_request']),
  payload: z.record(z.string(), z.unknown()),
  serverDescription: z.string().min(1),
});
export type WebhookConfig = z.infer<typeof configSchema>;

const sha = z.string().regex(/^[0-9a-f]{40}$/);
const pushSchema = z.object({ ref: z.string().regex(/^refs\/heads\/.+/), after: sha, deleted: z.literal(false) });
const prSchema = z.object({
  action: z.enum(['opened', 'synchronize', 'reopened']),
  repository: z.object({ full_name: z.string().min(1) }),
  pull_request: z.object({
    head: z.object({ sha, ref: z.string().min(1), repo: z.object({ full_name: z.string().min(1) }) }),
    base: z.object({ ref: z.string().min(1) }),
  }),
});

export function parseWebhookConfig(input: unknown): WebhookConfig {
  const parsed = configSchema.safeParse(input);
  // Do not print Zod errors: the config contains a signing secret and payload.
  if (!parsed.success) throw new Error('Config requires url, secret, event (push/pull_request), payload, and serverDescription. See webhook.example.json.');
  const config = parsed.data;
  const url = new URL(config.url);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || !/^\/api\/webhook\/[^/]+$/.test(url.pathname)) {
    throw new Error('url must be an http(s) /api/webhook/<id> endpoint without credentials, query, or fragment.');
  }
  if (/REPLACE|YOUR_WEBHOOK/i.test(config.url) || config.secret.startsWith('REPLACE_') || config.serverDescription.startsWith('REPLACE_')) {
    throw new Error('Replace the example config placeholders before running the benchmark.');
  }
  if (config.event === 'push') {
    if (!pushSchema.safeParse(config.payload).success) throw new Error('Push payload requires refs/heads/<branch>, a 40-character lowercase after SHA, and deleted: false.');
  } else {
    const pr = prSchema.safeParse(config.payload);
    if (!pr.success) throw new Error('PR payload needs an eligible action, repository.full_name, head sha/ref/repo.full_name, and base.ref.');
    if (pr.data.repository.full_name !== pr.data.pull_request.head.repo.full_name) throw new Error('Use a same-repository PR: fork PRs cannot enqueue a run.');
  }
  return config;
}

export type DeliverySample = { ok: true, serverMs: number } | { ok: false, status?: number, error: string };

export async function postDelivery(config: WebhookConfig, timeoutMs: number): Promise<DeliverySample> {
  const body = JSON.stringify(config.payload);
  try {
    const response = await fetch(config.url, {
      method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'content-type': 'application/json',
        'x-github-event': config.event,
        'x-github-delivery': randomUUID(),
        'x-hub-signature-256': `sha256=${createHmac('sha256', config.secret).update(body).digest('hex')}`,
        'x-deplo-benchmark': '1',
      },
    });
    // Consume the body to reuse the HTTP connection; never put its contents in a report.
    await response.arrayBuffer();
    if (!response.ok) return { ok: false, status: response.status, error: 'HTTP failure; inspect the Webhook Events page/server logs.' };
    const match = response.headers.get('server-timing')?.match(/(?:^|,)\s*deplo_webhook_enqueue;dur=(\d+(?:\.\d+)?)\s*(?:,|$)/);
    const serverMs = match ? Number(match[1]) : NaN;
    if (!Number.isFinite(serverMs)) return {
      ok: false, status: response.status,
      error: 'No enqueue timing: enable DEPLO_BENCHMARK_TIMING=1 on the server, check branch filters and saved definition, and ensure Redis is reachable.',
    };
    return { ok: true, serverMs };
  } catch {
    return { ok: false, error: 'Request failed, timed out, or redirected; check the endpoint/server. The server may still have created a run.' };
  }
}
