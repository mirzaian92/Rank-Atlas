import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const full = new Intl.NumberFormat("en-US");

/** 1234567 -> "1.2M"; null/undefined -> "—" */
export function fmtCompact(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return compact.format(n);
}

export function fmtNumber(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return full.format(Math.round(n));
}

export function fmtCurrency(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  if (Math.abs(n) >= 10000) return "$" + compact.format(n);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n);
}

export function fmtPercent(n: number | null | undefined, digits = 1): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return `${n.toFixed(digits)}%`;
}

/** Percent change between two values; null when not computable. */
export function pctChange(current: number | null | undefined, previous: number | null | undefined): number | null {
  if (current == null || previous == null || previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

export function fmtDate(d: string | Date, opts: Intl.DateTimeFormatOptions = { month: "short", year: "numeric" }) {
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString("en-US", { timeZone: "UTC", ...opts });
}

/** Strip protocol/www/path from a user-entered domain. */
export function normalizeDomain(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[/?#].*$/, "");
}

/**
 * A domain or a single page. Input with a path (or query) beyond "/" is a page: it is kept as an
 * absolute URL (scheme added if missing, #fragment dropped, host lower-cased, www and path kept
 * exactly — DataForSEO matches page URLs as indexed). Anything else becomes a bare domain.
 */
export function parseTarget(input: string): { kind: "domain" | "page"; value: string; domain: string } {
  const raw = input.trim();
  const domain = normalizeDomain(raw);
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    const path = u.pathname === "/" ? "" : u.pathname;
    if (path || u.search) return { kind: "page", value: `${u.protocol}//${u.host.toLowerCase()}${u.pathname}${u.search}`, domain };
  } catch {
    // fall through to domain
  }
  return { kind: "domain", value: domain, domain };
}

/** True for a page target (absolute URL) as produced by parseTarget. */
export const isPageTarget = (q: string | null | undefined) => /^https?:\/\//i.test(q ?? "");

export function looksLikeDomain(input: string): boolean {
  const v = normalizeDomain(input);
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(v) && !/\s/.test(input.trim());
}
