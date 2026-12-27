"use client";
import Link from "next/link";
import { useSearchState } from "@/lib/client/use-search-state";

/** Opens page-level Organic Research (every keyword this exact URL ranks for) in the current market. */
export function PageKeywordsLink({ url }: { url: string }) {
  const { market, language } = useSearchState();
  return (
    <Link
      href={`/seo/organic-research?${new URLSearchParams({ q: url, db: market.id, lang: language.code })}`}
      className="whitespace-nowrap text-xs text-brand hover:underline"
      title="See every keyword this page ranks for"
    >
      Page keywords →
    </Link>
  );
}
