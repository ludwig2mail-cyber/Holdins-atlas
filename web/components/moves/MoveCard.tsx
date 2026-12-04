"use client";
// One move, one card: who, what, how much, and a one-line summary. Built to read well as a screenshot.
import Link from "next/link";
import { date, quarterLabel } from "@/lib/format";
import type { QuarterMove } from "@/lib/types";
import { ChangeChip, FundAvatar, cx } from "../ui";
import { ACTION, cusipOf, figure, shareChange, weight } from "./kinds";

export interface FundLite {
  name: string;
  initials: string;
}

export function EtfTag({ className }: { className?: string }) {
  return (
    <span
      title="Index fund or ETF"
      className={cx("inline-flex h-[20px] shrink-0 items-center rounded-full border border-border px-1.5 text-[10px] font-semibold tracking-[0.06em] text-muted", className)}
    >
      ETF
    </span>
  );
}

export function MoveCard({ m, fund, quarter, filed, busy, onShare, enter }: {
  m: QuarterMove;
  fund: FundLite;
  quarter: string;
  /** the fund's original 13F filing date for this quarter, when known */
  filed: string | null;
  busy: boolean;
  onShare: (m: QuarterMove) => void;
  /** first-view entrance delay in ms; undefined = no entrance */
  enter?: number;
}) {
  const fig = figure(m);
  const cusip = cusipOf(m.k);
  const title = m.t ?? m.n;
  const exit = m.c === "EXIT";
  const shares = shareChange(m);
  return (
    <article
      className={cx("flex h-full flex-col rounded-[14px] border border-border bg-surface p-5", enter != null && "mv-in")}
      style={enter != null ? ({ ["--d" as string]: `${enter}ms` } as React.CSSProperties) : undefined}
    >
      <div className="flex items-center gap-3">
        <FundAvatar initials={fund.initials} size={32} />
        <Link href={`/fund/${m.f}/`} className="-my-2.5 min-w-0 flex-1 truncate rounded py-2.5 text-[14px] font-medium text-text hover:underline hover:decoration-border-strong hover:underline-offset-4">
          {fund.name}
        </Link>
        <ChangeChip c={m.c} />
      </div>

      <div className="mt-6 min-w-0">
        <div className="flex min-h-8 min-w-0 items-center gap-2">
          {m.s ? (
            <Link href={`/stock/${m.s}/`} title={title} className={cx("min-w-0 rounded hover:underline hover:decoration-border-strong hover:underline-offset-4", titleCls(!!m.t))}>
              {title}
            </Link>
          ) : (
            <span title={title} className={cx("min-w-0", titleCls(!!m.t))}>{title}</span>
          )}
          {m.etf && <EtfTag />}
        </div>
        <div className="mt-1 truncate text-[13px] text-muted">
          {m.t ? m.n : cusip ? <span className="num">CUSIP {cusip}</span> : <span aria-hidden>&nbsp;</span>}
        </div>
      </div>

      {/* The figures, the same three the share image carries. The one-line sentence that used to sit here repeated
          them word for word, so it now only names the Share button for screen readers.
          The supporting figures wrap as one group, so on a narrow card they drop together under the headline
          instead of leaving the share change stranded on a line of its own. */}
      <div className="mt-5 mb-6 flex flex-wrap items-end gap-x-6 gap-y-4">
        <dl>
          <div className="flex flex-col-reverse">
            <dt className="mt-2 text-[12px] text-muted">{fig.label}</dt>
            <dd className="fig text-[30px] font-medium leading-none tracking-[-0.02em] text-text">{fig.value}</dd>
          </div>
        </dl>
        <dl className="flex items-end gap-x-6">
          <div className="flex flex-col-reverse">
            <dt className="mt-2 text-[12px] text-muted">{exit ? "of portfolio before" : m.c === "NEW" ? "of portfolio now" : "of portfolio"}</dt>
            <dd className="num whitespace-nowrap text-[17px] font-medium leading-none text-text">
              {exit ? weight(m.wb) : m.c === "NEW" ? weight(m.wa) : <>{weight(m.wb)}<span aria-hidden className="mx-1.5 font-normal text-muted">→</span><span className="sr-only"> to </span>{weight(m.wa)}</>}
            </dd>
          </div>
          {shares && (
            <div className="flex flex-col-reverse">
              <dt className="mt-2 text-[12px] text-muted">shares</dt>
              <dd className="num text-[17px] font-medium leading-none text-text">{shares}</dd>
            </div>
          )}
        </dl>
      </div>

      <div className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-4">
        <span className="min-w-0 text-[12px] leading-snug text-muted">
          {quarterLabel(quarter)}
          {filed && <> · filed <span className="whitespace-nowrap">{date(filed)}</span></>}
        </span>
        <button
          type="button"
          disabled={busy}
          onClick={() => onShare(m)}
          aria-label={`Share image: ${fund.name}, ${(ACTION[m.c] ?? ACTION.NEW).word.toLowerCase()} in ${title}, ${fig.value} ${fig.label}`}
          className="press -my-1 inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-border px-3.5 text-[12px] font-medium text-muted hover:border-border-strong hover:text-text disabled:opacity-60 sm:h-8 sm:px-3"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {busy ? "Rendering…" : "Share"}
        </button>
      </div>
    </article>
  );
}

function titleCls(ticker: boolean) {
  return ticker
    ? "num truncate text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-text"
    : "line-clamp-2 text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-text";
}

export function MoveCardSkeleton() {
  return (
    <div className="rounded-[14px] border border-border bg-surface p-5">
      <div className="flex items-center gap-3">
        <span className="skeleton h-8 w-8 rounded-[10px]" aria-hidden />
        <span className="skeleton h-4 flex-1" aria-hidden />
      </div>
      <div className="skeleton mt-6 h-8 w-24" aria-hidden />
      <div className="skeleton mt-2 h-4 w-40" aria-hidden />
      <div className="mt-5 flex gap-8">
        <div className="skeleton h-12 w-28" aria-hidden />
        <div className="skeleton h-12 w-20" aria-hidden />
      </div>
      <div className="skeleton mt-6 h-4 w-44" aria-hidden />
    </div>
  );
}
