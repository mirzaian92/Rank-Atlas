"use client";
import { useState } from "react";
import { Section } from "@/components/report/section";
import { Button } from "@/components/ui/button";
import { fmtCurrency } from "@/lib/utils";

/** Placeholder for an optional, separately billed section, with an explicit cost before loading. */
export function LoadOptional({ title, text, cost, onLoad, choices, className, bare }: {
  title: string; text: string; cost?: number; onLoad?: () => void;
  /** Several priced options (e.g. 3 / 6 / 12 months) instead of a single Load button. */
  choices?: { label: string; cost: number; onLoad: () => void }[];
  className?: string; bare?: boolean;
}) {
  const [loading, setLoading] = useState(false);
  const body = (
    <div className="flex flex-col items-center justify-center gap-3 px-5 py-10 text-center">
      {bare && <div className="text-[13px] font-semibold text-ink">{title}</div>}
      <p className="max-w-md text-[12.5px] text-ink-3">{text}</p>
      {choices ? (
        <div className="flex flex-wrap justify-center gap-2">
          {loading ? <Button size="sm" variant="outline" disabled>Loading…</Button> : choices.map((c) => (
            <Button key={c.label} size="sm" variant="outline" onClick={() => { setLoading(true); c.onLoad(); }}>
              {c.label} · ≈ {fmtCurrency(c.cost, 3)}
            </Button>
          ))}
        </div>
      ) : (
        <Button size="sm" variant="outline" disabled={loading} onClick={() => { setLoading(true); onLoad?.(); }}>
          {loading ? "Loading…" : <>Load · ≈ {fmtCurrency(cost ?? 0, 2)}</>}
        </Button>
      )}
      <p className="text-[11px] text-ink-3">The rest of this report is re-used from cache, so only this part is billed.</p>
    </div>
  );
  return bare ? body : <Section className={className} title={title}>{body}</Section>;
}
