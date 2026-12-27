import "server-only";
import { dbAvailable, prisma } from "@/lib/server/db";

export type UsageEntry = {
  api: string;
  endpoint: string;
  tool?: string;
  cacheKey?: string;
  cacheHit?: boolean;
  httpStatus?: number;
  statusCode?: number;
  statusMessage?: string;
  costUsd?: number;
  estimatedUsd?: number;
  durationMs?: number;
  resultCount?: number;
  error?: string;
};

export async function logUsage(e: UsageEntry) {
  if (!(await dbAvailable())) {
    console.warn("[dataforseo] usage not persisted (database unavailable)", e.endpoint, e.costUsd);
    return;
  }
  await prisma.apiRequestLog.create({ data: { ...e, costUsd: e.costUsd ?? 0, estimatedUsd: e.estimatedUsd ?? 0 } }).catch((err) => {
    console.error("[dataforseo] failed to log usage", err);
  });
}

function startOfDayUtc(d = new Date()) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
function startOfMonthUtc(d = new Date()) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

export async function spendSince(since: Date): Promise<number> {
  if (!(await dbAvailable())) return 0;
  const agg = await prisma.apiRequestLog.aggregate({ _sum: { costUsd: true }, where: { createdAt: { gte: since }, cacheHit: false } });
  return Number(agg._sum.costUsd ?? 0);
}

export const spendToday = () => spendSince(startOfDayUtc());
export const spendThisMonth = () => spendSince(startOfMonthUtc());

type Grouped = { cacheHit: boolean; _sum: { costUsd: unknown }; _count: { _all: number } };
export type SpendRow = { key: string; extra?: string; costUsd: number; requests: number; cacheHits: number; avgUsd: number; share: number };

/** Merge (key, cacheHit) groups into one row per key, most expensive first, with share of total spend. */
export function rollUp<T extends Grouped>(rows: T[], key: (r: T) => string, extra?: (r: T) => string): SpendRow[] {
  const m = new Map<string, SpendRow>();
  for (const r of rows) {
    const k = key(r);
    const row = m.get(k) ?? { key: k, extra: extra?.(r), costUsd: 0, requests: 0, cacheHits: 0, avgUsd: 0, share: 0 };
    if (r.cacheHit) row.cacheHits += r._count._all;
    else { row.requests += r._count._all; row.costUsd += Number(r._sum.costUsd ?? 0); }
    m.set(k, row);
  }
  const out = [...m.values()];
  const total = out.reduce((s, r) => s + r.costUsd, 0);
  for (const r of out) { r.avgUsd = r.requests ? r.costUsd / r.requests : 0; r.share = total ? r.costUsd / total : 0; }
  return out.sort((a, b) => b.costUsd - a.costUsd || b.requests - a.requests);
}

export async function usageSummary() {
  if (!(await dbAvailable())) return null;
  const monthStart = startOfMonthUtc();
  const [today, month, requests, cacheHits, byTool, byEndpoint, recent, daily] = await Promise.all([
    spendToday(),
    spendThisMonth(),
    prisma.apiRequestLog.count({ where: { createdAt: { gte: monthStart }, cacheHit: false } }),
    prisma.apiRequestLog.count({ where: { createdAt: { gte: monthStart }, cacheHit: true } }),
    prisma.apiRequestLog.groupBy({ by: ["tool", "cacheHit"], where: { createdAt: { gte: monthStart } }, _sum: { costUsd: true }, _count: { _all: true } }),
    prisma.apiRequestLog.groupBy({ by: ["endpoint", "api", "cacheHit"], where: { createdAt: { gte: monthStart } }, _sum: { costUsd: true }, _count: { _all: true } }),
    prisma.apiRequestLog.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.$queryRaw<{ day: Date; cost: number; requests: bigint }[]>`
      SELECT date_trunc('day', "createdAt") AS day, COALESCE(SUM("costUsd"),0)::float AS cost, COUNT(*) AS requests
      FROM "ApiRequestLog" WHERE "createdAt" >= NOW() - INTERVAL '30 days' AND "cacheHit" = false
      GROUP BY 1 ORDER BY 1`,
  ]);
  return {
    todayUsd: today,
    monthUsd: month,
    requestsThisMonth: requests,
    cacheHitsThisMonth: cacheHits,
    byTool: rollUp(byTool, (r) => r.tool ?? "—").map(({ key, ...v }) => ({ tool: key, ...v })),
    byEndpoint: rollUp(byEndpoint, (r) => r.endpoint, (r) => r.api).map(({ key, extra, ...v }) => ({ endpoint: key, api: extra ?? "", ...v })),
    daily: daily.map((d) => ({ date: d.day.toISOString().slice(0, 10), costUsd: d.cost, requests: Number(d.requests) })),
    recent: recent.map((r) => ({
      id: r.id, createdAt: r.createdAt.toISOString(), endpoint: r.endpoint, tool: r.tool, cacheHit: r.cacheHit,
      statusCode: r.statusCode, costUsd: Number(r.costUsd), durationMs: r.durationMs, error: r.error,
    })),
  };
}

/** Compact snapshot for the header usage meter (polled every ~20 s). */
export async function usageMeter() {
  if (!(await dbAvailable())) return null;
  const day = startOfDayUtc();
  const month = startOfMonthUtc();
  const [todayAgg, monthAgg, todayHits, recent, lastPaid] = await Promise.all([
    // Free endpoints (balance check, task polling) cost $0 and are not counted as paid requests.
    prisma.apiRequestLog.aggregate({ where: { createdAt: { gte: day }, cacheHit: false, costUsd: { gt: 0 } }, _sum: { costUsd: true }, _count: { _all: true } }),
    prisma.apiRequestLog.aggregate({ where: { createdAt: { gte: month }, cacheHit: false, costUsd: { gt: 0 } }, _sum: { costUsd: true }, _count: { _all: true } }),
    prisma.apiRequestLog.aggregate({ where: { createdAt: { gte: day }, cacheHit: true }, _sum: { estimatedUsd: true }, _count: { _all: true } }),
    prisma.apiRequestLog.findMany({ where: { createdAt: { gte: day } }, orderBy: { createdAt: "desc" }, take: 6 }),
    prisma.apiRequestLog.findFirst({ where: { cacheHit: false, costUsd: { gt: 0 } }, orderBy: { createdAt: "desc" } }),
  ]);
  return {
    todayUsd: Number(todayAgg._sum.costUsd ?? 0),
    monthUsd: Number(monthAgg._sum.costUsd ?? 0),
    paidRequestsToday: todayAgg._count._all,
    paidRequestsMonth: monthAgg._count._all,
    cacheHitsToday: todayHits._count._all,
    savedTodayUsd: Number(todayHits._sum.estimatedUsd ?? 0),
    lastPaidAt: lastPaid?.createdAt.toISOString() ?? null,
    recent: recent.map((r) => ({
      id: r.id, createdAt: r.createdAt.toISOString(), tool: r.tool, endpoint: r.endpoint, cacheHit: r.cacheHit,
      costUsd: Number(r.costUsd), error: r.error,
    })),
    /** UTC boundaries so the UI can say when "today" resets. */
    dayStartsAt: day.toISOString(),
  };
}
