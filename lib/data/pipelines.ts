import prisma from "@/lib/prisma";
import type {
  Prisma,
  Pipeline as PrismaPipeline,
  RunStatus as PrismaRunStatus,
} from "@/generated/prisma/client";
import { fromDefinition } from "@/lib/pipeline/definition";
import type { EnvType, GraphJson, PipelineStatus } from "@/lib/types";
import {
  ALL,
  PIPELINE_FILTERS,
  type PipelineFilters,
} from "@/lib/filters/options";
import { dateRangeCutoff, invert, parseFilters } from "@/lib/filters/parse";
import {
  DEFAULT_PAGE_SIZE,
  pageWindow,
  type Page,
} from "@/lib/utils/pagination";

export type Pipeline = Omit<PrismaPipeline, "createdById" | "lastRunId"> & {
  lastRun: string | null;
  status: PipelineStatus;
  runNumber?: number;
  createdBy?: string | null;
  defaultEnvironment?: {
    name: string;
    type: EnvType;
  } | null;
};

const RUN_STATUS_MAP: Record<PrismaRunStatus, PipelineStatus> = {
  QUEUED: "queued",
  RUNNING: "running",
  SUCCEEDED: "succeeded",
  FAILED: "failed",
  CANCELLED: "cancelled",
};

const STATUS_TO_PRISMA = invert(RUN_STATUS_MAP);

/*
 Gets the pipelines with the filtered status. 

 We do this approach rather than just doing the following strategy: 
    1. 'runs: orderBy: { createdAt: "desc" }, take: 1'
    2. check if that run has the filtered status 

  because it breaks when pagination is added -- a page of 10 might filter to just 3 runs with the filtered status, even if 10+ runs have that status
*/
function statusWhere(status: PipelineFilters["status"]) {
  if (status === ALL) return {};
  if (status === "idle") return { lastRunId: null };
  return { lastRun: { status: STATUS_TO_PRISMA[status] } };
}

function pipelinesWhere({ status, updated }: PipelineFilters, query = ""): Prisma.PipelineWhereInput {
  const updatedSince = dateRangeCutoff(updated);
  return {
    ...statusWhere(status),
    ...(updatedSince && { updatedAt: { gte: updatedSince } }),
    ...(query && {
      OR: [
        { name: { contains: query, mode: "insensitive" } },
        { repoUrl: { contains: query, mode: "insensitive" } },
      ],
    }),
  };
}

async function findPipelines(args: {
  where: ReturnType<typeof pipelinesWhere>;
  skip?: number;
  take?: number;
}): Promise<Pipeline[]> {
  const pipelines = await prisma.pipeline.findMany({
    ...args,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    include: { lastRun: true },
  });

  return pipelines.map(({ lastRun, lastRunId: _lastRunId, ...pipeline }) => ({
    ...pipeline,
    status: lastRun ? RUN_STATUS_MAP[lastRun.status] : "idle",
    lastRun: lastRun?.id ?? null,
    runNumber: lastRun?.runNumber,
  }));
}

// Unpaginated: Used by WebhookModal so users can select pipelines
export async function getPipelines(
  filters: PipelineFilters = parseFilters({}, PIPELINE_FILTERS),
): Promise<Pipeline[]> {
  return findPipelines({ where: pipelinesWhere(filters) });
}

export async function getPipelinesPage(
  filters: PipelineFilters,
  query = "",
  page: number,
  pageSize = DEFAULT_PAGE_SIZE,
): Promise<Page<Pipeline>> {
  const search = query.trim().toLowerCase();
  const where = pipelinesWhere(filters, search);
  const total = await prisma.pipeline.count({ where });
  const { skip, take, ...meta } = pageWindow(page, total, pageSize);

  return { rows: await findPipelines({ where, skip, take }), total, ...meta };
}

// the subtitle counts every pipeline regardless of filtering
export async function countPipelines(): Promise<number> {
  return prisma.pipeline.count();
}

export async function getPipelineById(id: string): Promise<Pipeline | null> {
  const pipeline = await prisma.pipeline.findUnique({
    where: { id },
    include: {
      lastRun: true,
      createdBy: { select: { name: true } },
      defaultEnvironment: { select: { name: true, type: true } },
    },
  });

  if (!pipeline) return null;

  const {
    lastRun,
    lastRunId: _lastRunId,
    defaultEnvironment,
    ...rest
  } = pipeline;

  return {
    ...rest,
    status: lastRun ? RUN_STATUS_MAP[lastRun.status] : "idle",
    lastRun: lastRun?.id ?? null,
    createdBy: pipeline.createdBy?.name ?? null,
    defaultEnvironment: defaultEnvironment
      ? {
        name: defaultEnvironment.name,
        type: defaultEnvironment.type.toLowerCase() as EnvType,
      }
      : null,
  };
}

export async function getPipelineDefinition(
  pipelineId: string,
): Promise<GraphJson & { defaultDirectory: string | null }> {
  const definition = await prisma.pipelineDefinition.findFirst({
    where: { pipelineId },
    orderBy: { version: "desc" },
  });

  if (!definition) return { nodes: [], edges: [], defaultDirectory: null };

  return {
    ...fromDefinition(definition.graphJson, definition.configJson),
    defaultDirectory: definition.defaultDirectory ?? null,
  };
}

// The newest saved definition with its id, which a run pins itself to. Null when the pipeline was never saved.
export async function getLatestDefinition(
  pipelineId: string,
): Promise<{ id: string; graphJson: unknown; configJson: unknown } | null> {
  const definition = await prisma.pipelineDefinition.findFirst({
    where: { pipelineId },
    orderBy: { version: "desc" },
    select: { id: true, graphJson: true, configJson: true },
  });

  if (!definition) return null;

  // Preserve raw values so readiness validation can reject malformed settings before normalization.
  return definition;
}
