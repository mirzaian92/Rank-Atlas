import "server-only";
import { z } from "zod";
import type { ToolId } from "@/lib/config/tools";
import { domainListSchema, domainSchema, keywordListSchema, keywordSchema, marketSchema, targetSchema } from "@/lib/validation/params";
import { mockDomainOverview, mockHistoricalTrends, mockOrganicCompetitors, mockOrganicKeywordPool, mockOrganicPages, mockOrganicSummary } from "@/lib/mock/domain";
import { applyRankedQuery, rankedQuerySchema } from "@/lib/reports/ranked-query";
import { applyKeywordQuery, keywordQuerySchema, wordGroups } from "@/lib/reports/keyword-query";
import { fetchKeywordMagic } from "@/lib/dataforseo/services/keyword-magic";
import { fetchOrganicCompetitors } from "@/lib/dataforseo/services/competitors";
import { fetchKeywordGap } from "@/lib/dataforseo/services/keyword-gap";
import { gapQuerySchema } from "@/lib/reports/keyword-gap";
import { applyAnchorQuery, applyBacklinkQuery, applyDomainQuery, blGapQuerySchema, blQuerySchema } from "@/lib/reports/backlink-query";
import { AUDIT_SAMPLES } from "@/lib/reports/backlink-risk";
import { isPageTarget } from "@/lib/utils";
import { fetchHistoricalTrends } from "@/lib/dataforseo/services/historical-trends";
import { fetchSerpAnalysis } from "@/lib/dataforseo/services/serp-analysis";
import { SERP_DEPTHS } from "@/lib/reports/serp";
import { fetchBacklinkAudit, fetchBacklinkGap, fetchBacklinkSummary, fetchBacklinkTable } from "@/lib/dataforseo/services/backlinks";
import { fetchKeywordDifficulty, fetchKeywordOverview } from "@/lib/dataforseo/services/keywords";
import { fetchOrganicKeywords, fetchOrganicPages, fetchOrganicSummary } from "@/lib/dataforseo/services/organic-research";
import { mockKeywordDifficulty, mockKeywordGap, mockKeywordMagicPool, mockKeywordOverview, mockSerpAnalysis } from "@/lib/mock/keywords";
import { mockBacklinkAnalytics, mockBacklinkAudit, mockBacklinkGap, mockPositionTracking, mockSiteAudit } from "@/lib/mock/links-site";
import { fetchDomainOverview } from "@/lib/dataforseo/services/domain-overview";

type Market = { market: string; locationCode: number; languageCode: string };
type LiveResult = { data: unknown; costUsd: number; cached: boolean; notes: string[]; endpoints: string[] };

type Handler<P> = {
  schema: z.ZodType<P>;
  mock: (p: P & Market) => unknown;
  live?: (p: P & Market) => Promise<LiveResult>;
  /** Shown under the page header for every response from this tool. */
  notes?: string[];
};

const q = <S extends z.ZodType>(s: S) => z.object({ q: s });
const ETV_NOTE = "Traffic figures are estimates modelled from rankings and search volume — not analytics or Search Console data.";

function h<P>(x: Handler<P>) {
  return x as unknown as Handler<unknown>;
}

export const REPORTS: Record<ToolId, Handler<unknown>> = {
  "domain-overview": h({
    schema: q(domainSchema).extend({
      months: z.coerce.number().int().min(1).max(60).default(12),
      // Optional, separately billed sections (history is charged per month).
      trend: z.enum(["0", "1"]).default("0"),
      anchors: z.enum(["0", "1"]).default("0"),
      backlinks: z.enum(["0", "1"]).default("0"),
      pages: z.enum(["0", "1"]).default("0"),
    }),
    mock: (p) => mockDomainOverview(p.q, p),
    live: (p) => fetchDomainOverview({ domain: p.q, locationCode: p.locationCode, languageCode: p.languageCode, months: p.months, trend: p.trend === "1", anchors: p.anchors === "1", backlinks: p.backlinks === "1", pages: p.pages === "1" }),
    notes: [ETV_NOTE],
  }),
  "organic-research": h({
    schema: q(targetSchema).extend({ view: z.enum(["summary", "keywords", "pages"]).default("summary"), trend: z.enum(["0", "1"]).default("0"), months: z.coerce.number().int().min(1).max(24).default(12) }).and(rankedQuerySchema),
    mock: (p) => {
      if (p.view === "pages") return mockOrganicPages(p.q, p, p.page, p.size);
      if (p.view === "keywords") {
        const { rows, total } = applyRankedQuery(mockOrganicKeywordPool(p.q, p), p);
        return { domain: p.q, total, page: p.page, size: p.size, rows };
      }
      // Page targets: mock keyword data for the page, but no monthly history (domain-only).
      if (isPageTarget(p.q)) return { ...mockOrganicSummary(p.q, p), targetKind: "page", history: [], historyLoaded: false };
      return mockOrganicSummary(p.q, p);
    },
    live: (p) => {
      const t = { domain: p.q, locationCode: p.locationCode, languageCode: p.languageCode };
      if (p.view === "pages") return fetchOrganicPages(t, p.page, p.size);
      if (p.view === "keywords") return fetchOrganicKeywords(t, p);
      return fetchOrganicSummary(t, { trend: p.trend === "1", months: p.months });
    },
    notes: [ETV_NOTE],
  }),
  "organic-competitors": h({
    schema: q(domainSchema),
    mock: (p) => mockOrganicCompetitors(p.q, p),
    live: (p) => fetchOrganicCompetitors({ domain: p.q, locationCode: p.locationCode, languageCode: p.languageCode }),
    notes: [ETV_NOTE],
  }),
  "keyword-overview": h({
    schema: q(keywordSchema).extend({ questions: z.enum(["0", "1"]).default("0") }),
    mock: (p) => mockKeywordOverview(p.q, p),
    live: (p) => fetchKeywordOverview({ keyword: p.q, locationCode: p.locationCode, languageCode: p.languageCode }, { questions: p.questions === "1" }),
  }),
  "keyword-magic-tool": h({
    schema: q(keywordSchema).and(keywordQuerySchema),
    mock: (p) => {
      const { rows, total } = applyKeywordQuery(mockKeywordMagicPool(p.q, p, p.mode), p);
      return { seed: p.q, mode: p.mode, total, page: p.page, size: p.size, rows, groups: wordGroups(rows, p.q) };
    },
    live: (p) => fetchKeywordMagic(p.q, p, p),
  }),
  "keyword-difficulty": h({
    schema: q(keywordListSchema),
    mock: (p) => mockKeywordDifficulty(p.q, p),
    live: (p) => fetchKeywordDifficulty(p.q, p),
  }),
  "keyword-gap": h({
    schema: q(domainListSchema).and(gapQuerySchema),
    mock: (p) => mockKeywordGap(p.q, p, p.sample),
    live: (p) => fetchKeywordGap(p.q, p, p.sample),
  }),
  "position-tracking": h({ schema: q(domainSchema), mock: (p) => mockPositionTracking(p.q, p), notes: ["Position history comes only from stored daily SERP checks — no backfilled history."] }),
  "backlink-analytics": h({
    schema: q(targetSchema).extend({ trend: z.enum(["0", "1"]).default("0") }).and(blQuerySchema),
    mock: (p) => {
      const m = mockBacklinkAnalytics(p.q, p);
      const page = <T,>(r: { rows: T[]; total: number }) => ({ domain: p.q, total: r.total, page: p.page, size: p.size, rows: r.rows });
      if (p.view === "backlinks") return page(applyBacklinkQuery(m.backlinks, p));
      if (p.view === "domains") return page(applyDomainQuery(m.referringDomains, p));
      if (p.view === "anchors") return page(applyAnchorQuery(m.anchors, p));
      const { backlinks: _b, referringDomains: _d, anchors: _a, ...summary } = m;
      return isPageTarget(p.q) ? { ...summary, targetKind: "page" as const, history: [] } : summary;
    },
    live: (p) => (p.view === "summary" ? fetchBacklinkSummary(p.q, { trend: p.trend === "1" }) : fetchBacklinkTable(p.q, p)),
  }),
  "backlink-gap": h({
    schema: q(domainListSchema).and(blGapQuerySchema),
    mock: (p) => mockBacklinkGap(p.q, p),
    live: (p) => fetchBacklinkGap(p.q, p),
  }),
  "backlink-audit": h({
    schema: q(domainSchema).extend({ sample: z.coerce.number().int().refine((n) => (AUDIT_SAMPLES as readonly number[]).includes(n), "Invalid sample size").default(250) }),
    mock: (p) => mockBacklinkAudit(p.q, p.sample),
    live: (p) => fetchBacklinkAudit(p.q, p.sample),
    notes: ["Risk labels are heuristics based on spam score, TLD and link patterns — not a Google penalty prediction. Review before disavowing."],
  }),
  "site-audit": h({ schema: q(domainSchema), mock: (p) => mockSiteAudit(p.q) }),
  "historical-trends": h({
    schema: q(domainSchema).extend({ span: z.enum(["1y", "2y", "5y"]).default("1y") }),
    mock: (p) => mockHistoricalTrends(p.q, p, p.span),
    live: (p) => fetchHistoricalTrends({ domain: p.q, locationCode: p.locationCode, languageCode: p.languageCode }, p.span),
    notes: [ETV_NOTE],
  }),
  "serp-analysis": h({
    schema: q(keywordSchema).extend({
      device: z.enum(["desktop", "mobile"]).default("desktop"),
      depth: z.coerce.number().int().refine((n) => (SERP_DEPTHS as readonly number[]).includes(n), "Invalid depth").default(10),
      enrich: z.enum(["0", "1"]).default("0").transform((v) => v === "1"),
      fresh: z.enum(["0", "1"]).default("0").transform((v) => v === "1"),
    }),
    mock: (p) => mockSerpAnalysis(p.q, p, p.device, p.depth),
    live: (p) => fetchSerpAnalysis(p.q, p, p),
  }),
};

export function parseReportParams(tool: ToolId, sp: URLSearchParams) {
  const raw = Object.fromEntries(sp.entries());
  const market = marketSchema.safeParse(raw);
  const params = REPORTS[tool].schema.safeParse(raw);
  if (!market.success) return { ok: false as const, issues: market.error.issues };
  if (!params.success) return { ok: false as const, issues: params.error.issues };
  return { ok: true as const, value: { ...(params.data as object), ...market.data } as Record<string, unknown> & Market };
}
