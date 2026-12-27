import { describe, expect, it } from "vitest";
import { isPageTarget, parseTarget } from "../src/lib/utils";
import { targetSchema } from "../src/lib/validation/params";

const url = "https://www.athleisuremag.com/the-latest/2021/10/3/meet-reishi-the-mushroom-taking-the-wellness-world-by-storm";

describe("parseTarget", () => {
  it("keeps a page URL whole (www and path preserved, host lower-cased, fragment dropped)", () => {
    expect(parseTarget(url)).toEqual({ kind: "page", value: url, domain: "athleisuremag.com" });
    expect(parseTarget("https://WWW.Example.com/Blog/Post?id=2#top").value).toBe("https://www.example.com/Blog/Post?id=2");
  });
  it("adds https:// to a pasted page without a scheme", () => {
    expect(parseTarget("example.com/blog/post")).toMatchObject({ kind: "page", value: "https://example.com/blog/post" });
  });
  it("treats a bare domain or the home page as a domain", () => {
    for (const v of ["example.com", "https://www.example.com/", "http://example.com", "www.example.com"]) {
      expect(parseTarget(v)).toMatchObject({ kind: "domain", value: "example.com" });
    }
  });
  it("isPageTarget recognises only absolute URLs", () => {
    expect(isPageTarget(url)).toBe(true);
    expect(isPageTarget("example.com")).toBe(false);
  });
});

describe("targetSchema", () => {
  it("accepts domains and pages, rejects junk", () => {
    expect(targetSchema.parse("Example.com")).toBe("example.com");
    expect(targetSchema.parse(url)).toBe(url);
    expect(targetSchema.safeParse("not a domain").success).toBe(false);
  });
});
