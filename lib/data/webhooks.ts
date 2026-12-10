import prisma from '@/lib/prisma';
import type { EventType, EnvType } from '@/lib/types';
import type { Prisma, EventType as PrismaEventType, Webhook as PrismaWebhook } from '@/generated/prisma';
import { ALL, WEBHOOK_FILTERS, type WebhookFilters } from '@/lib/filters/options';
import { parseFilters } from '@/lib/filters/parse';
import { DEFAULT_PAGE_SIZE, pageWindow, type Page } from '@/lib/utils/pagination';



const EVENT_TYPE_MAP: Record<PrismaEventType, EventType> = {
  PUSH: 'push',
  PULL_REQUEST: 'pull-request',
  PING: 'ping',
  UNRECOGNIZED: 'unrecognized'
}



export type Webhook = Omit<PrismaWebhook, "createdById" | "events"> & {
  createdBy?: string | null;
  events: EventType[];
  pipelineName?: string | null;
  // The pipeline's own Repo URL, so the UI can warn when webhook runs won't check out code from GitHub
  pipelineRepoUrl?: string | null;
  environment?: {
    name: string;
    type: EnvType;
  } | null;
}



// WebhookOrderByWithRelationInput - the type Prisma generates for the orderBy arg of prisma.webhook.findMany. 
const WEBHOOK_ORDER: Record<WebhookFilters['recency'], Prisma.WebhookOrderByWithRelationInput[]> = {
  'most-recent': [{ createdAt: 'desc' }, { id: 'desc' }],
  'least-recent': [{ createdAt: 'asc' }, { id: 'asc' }],
  'delivered-recent': [{ lastDelivery: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }, { id: 'desc' }],
  'delivered-least': [{ lastDelivery: { sort: 'asc', nulls: 'first' } }, { createdAt: 'desc' }, { id: 'desc' }],
};



export async function getWebhooksPage(filters: WebhookFilters = parseFilters({}, WEBHOOK_FILTERS), query = "", page = 1, pageSize = DEFAULT_PAGE_SIZE): Promise<Page<Webhook>> {
  const search = query.trim().toLowerCase();
  const { active, recency } = filters;

  const where: Prisma.WebhookWhereInput = {
    ...(active !== ALL && { isActive: active === 'active' }),
    ...(search && {
      OR: [
        { pipeline: { name: { contains: search, mode: "insensitive" } } },
        { pipeline: { repoUrl: { contains: search, mode: "insensitive" } } },
        { environment: { name: { contains: search, mode: "insensitive" } } }
      ],
    }),
  };

  const total = await prisma.webhook.count({ where });
  const { skip, take, ...meta } = pageWindow(page, total, pageSize);

  const webhooks = await prisma.webhook.findMany({
    where,
    skip,
    take,
    orderBy: WEBHOOK_ORDER[recency],
    include: {
      pipeline: {
        select: { name: true, repoUrl: true }
      },
      environment: {
        select: { name: true, type: true }
      }
    }
  });

  const rows = webhooks.map((w) => ({
    ...w,
    events: w.events.map((event) => EVENT_TYPE_MAP[event]),
    pipelineName: w.pipeline?.name,
    pipelineRepoUrl: w.pipeline?.repoUrl ?? null,
    environment: w.environment ? {
      name: w.environment.name,
      type: w.environment.type.toLowerCase() as EnvType
    } : null,
  }));
  return { rows, total, ...meta };
}



export async function getWebhookById(id: string): Promise<Webhook | null> {
  const webhook = await prisma.webhook.findUnique({
    where: { id },
    include: {
      pipeline: {
        select: { name: true, repoUrl: true }
      },
      environment: {
        select: { name: true, type: true }
      },
      createdBy: { select: { name: true } }
    }
  });

  if (!webhook) return null;

  return {
    ...webhook,
    events: webhook.events.map((event) => EVENT_TYPE_MAP[event]),
    pipelineName: webhook.pipeline?.name,
    pipelineRepoUrl: webhook.pipeline?.repoUrl ?? null,
    environment: webhook.environment ? {
      name: webhook.environment.name,
      type: webhook.environment.type.toLowerCase() as EnvType
    } : null,
    createdBy: webhook.createdBy?.name ?? null,
  }
}