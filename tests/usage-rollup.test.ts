import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/server/db", () => ({ dbAvailable: async () => false, prisma: {} }));
import { rollUp } from "../src/lib/dataforseo/usage";

const g = (endpoint: string, cacheHit: boolean, cost: number, n: number) => ({ endpoint, cacheHit, _sum: { costUsd: cost }, _count: { _all: n } });
describe("rollUp", () => {
  it("merges paid and cached rows, sorts by spend and computes shares", () => {
    const rows = rollUp([g("a", false, 0.1, 2), g("a", true, 0, 5), g("b", false, 0.3, 1), g("c", true, 0, 3)], (r) => r.endpoint);
    expect(rows.map((r) => r.key)).toEqual(["b", "a", "c"]);
    expect(rows[1]).toMatchObject({ requests: 2, cacheHits: 5, avgUsd: 0.05 });
    expect(rows[0].share).toBeCloseTo(0.75);
    expect(rows[2]).toMatchObject({ costUsd: 0, requests: 0, avgUsd: 0, share: 0 });
  });
});
