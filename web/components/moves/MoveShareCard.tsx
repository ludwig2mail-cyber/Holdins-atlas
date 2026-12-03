"use client";
// The 1200×630 share image for one move. Mounted only while an export is running.
import { forwardRef } from "react";
import { date, quarterLabel, signedPct } from "@/lib/format";
import type { QuarterMove } from "@/lib/types";
import { ShareFrame } from "../ShareFrame";
import { ACTION, cusipOf, figure, weight } from "./kinds";
import type { FundLite } from "./MoveCard";

export const MoveShareCard = forwardRef<HTMLDivElement, { m: QuarterMove; fund: FundLite; quarter: string; filed: string | null }>(
  function MoveShareCard({ m, fund, quarter, filed }, ref) {
    const a = ACTION[m.c] ?? ACTION.NEW;
    const fig = figure(m);
    const cusip = cusipOf(m.k);
    const exit = m.c === "EXIT";
    const footer = filed
      ? `Source: SEC Form 13F, filed ${date(filed)}`
      : `Source: SEC Form 13F for ${quarterLabel(quarter)}`;
    return (
      <ShareFrame ref={ref} eyebrow={`Biggest moves · ${quarterLabel(quarter)}`} footer={footer}>
        <div className="flex min-w-0 items-center" style={{ gap: 20 }}>
          <span
            className="inline-flex shrink-0 items-center justify-center border border-border bg-surface-2 font-semibold text-text"
            style={{ width: 60, height: 60, borderRadius: 16, fontSize: 22 }}
          >
            {fund.initials}
          </span>
          <span className="min-w-0 truncate" style={{ fontSize: 34, fontWeight: 600, letterSpacing: "-0.02em" }}>{fund.name}</span>
        </div>

        <div style={{ marginTop: 36, fontSize: 22, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: a.tone }}>
          <span style={{ fontSize: 16, marginRight: 10 }}>{a.glyph}</span>
          {a.word}
        </div>

        <div className="flex min-w-0 items-baseline" style={{ marginTop: 10, gap: 24 }}>
          {m.t ? (
            <>
              <span className="num shrink-0" style={{ fontSize: 104, fontWeight: 600, lineHeight: 1.05, letterSpacing: "-0.03em" }}>{m.t}</span>
              <span className="min-w-0 truncate" style={{ fontSize: 32, color: "var(--muted)" }}>{m.n}</span>
            </>
          ) : (
            <span className="min-w-0 truncate" style={{ fontSize: 68, fontWeight: 600, lineHeight: 1.15, letterSpacing: "-0.025em" }}>{m.n}</span>
          )}
          {m.etf && (
            <span className="shrink-0 border border-border" style={{ fontSize: 18, fontWeight: 600, letterSpacing: "0.06em", color: "var(--muted)", borderRadius: 999, padding: "2px 12px" }}>
              ETF
            </span>
          )}
        </div>
        {!m.t && cusip && <div className="num" style={{ marginTop: 6, fontSize: 22, color: "var(--muted)" }}>CUSIP {cusip}</div>}

        <div className="flex" style={{ marginTop: 44, gap: 88 }}>
          <Big value={fig.value} label={exit ? "stake sold" : m.c === "NEW" ? "new position" : m.c === "ADD" ? "added" : "cut"} />
          <Big value={weight(exit ? m.wb : m.wa)} label={exit ? "of portfolio before" : "of portfolio now"} />
          {(m.c === "ADD" || m.c === "TRIM") && m.pct != null && <Big value={signedPct(m.pct, 0)} label="change in shares" />}
        </div>
      </ShareFrame>
    );
  },
);

function Big({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <div className="num" style={{ fontSize: 60, fontWeight: 500, lineHeight: 1, letterSpacing: "-0.02em" }}>{value}</div>
      <div style={{ marginTop: 12, fontSize: 20, color: "var(--muted)" }}>{label}</div>
    </div>
  );
}
