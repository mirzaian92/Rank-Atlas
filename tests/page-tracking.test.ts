import { describe, expect, it } from "vitest";
import { matchesTarget, pageKey } from "../src/lib/reports/tracking";

const page = "https://www.athleisuremag.com/the-latest/2021/10/3/meet-reishi";

describe("pageKey", () => {
  it("ignores protocol, www, trailing slash and fragment but keeps path case and query", () => {
    expect(pageKey("http://athleisuremag.com/the-latest/2021/10/3/meet-reishi/#x")).toBe(pageKey(page));
    expect(pageKey("https://Example.com/Blog/?p=1")).toBe("example.com/Blog?p=1");
    expect(pageKey("https://example.com/a")).not.toBe(pageKey("https://example.com/A"));
  });
});

describe("matchesTarget", () => {
  it("domain target: any page on the domain or a subdomain", () => {
    expect(matchesTarget({ domain: "www.athleisuremag.com", url: "https://www.athleisuremag.com/x" }, "athleisuremag.com")).toBe(true);
    expect(matchesTarget({ domain: "shop.athleisuremag.com" }, "athleisuremag.com")).toBe(true);
    expect(matchesTarget({ domain: "other.com" }, "athleisuremag.com")).toBe(false);
  });
  it("page target: only that exact page", () => {
    expect(matchesTarget({ domain: "www.athleisuremag.com", url: page + "/" }, page)).toBe(true);
    expect(matchesTarget({ domain: "www.athleisuremag.com", url: "https://www.athleisuremag.com/another-post" }, page)).toBe(false);
    expect(matchesTarget({ domain: "www.athleisuremag.com", url: null }, page)).toBe(false);
  });
});
