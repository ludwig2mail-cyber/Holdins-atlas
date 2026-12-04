"use client";
// One card per starred fund or stock: a big number first, then what changed, then the details.
import Link from "next/link";
import { useData } from "@/lib/data";
import { count, date, money, quarterLabel, signedMoney, signedPct } from "@/lib/format";
import type { ChangeType, FundQuarterDetail, Move, StockFile, Style } from "@/lib/types";
import { Card, ChangeChip, FundAvatar, Label, Skeleton, StyleTag, Term, TickerLink, cx } from "../ui";

export interface WatchFund {
  slug: string;
  name: string;
  manager: string;
  style: Style;
  initials: string;
  /** newest quarter this fund filed for */
  lq: string;
  /** total reported value (option notional included), stock portfolio value, stock positions and filing date for lq */
  v: number;
  sv: number;
  n: number;
  f: string;
  /** previous filed quarter and its stock portfolio value, when there is one */
  pq: string | null;
  psv: number | null;
}

type MoveKind = "NEW" | "ADD" | "TRIM" | "EXIT";
const KINDS: MoveKind[] = ["NEW", "ADD", "TRIM", "EXIT"];

function NewFilingBadge() {
  return (
    <span className="inline-flex h-[22px] shrink-0 items-center gap-1.5 rounded-full bg-buy-soft px-2 text-[11px] font-semibold text-buy">
      <span aria-hidden className="pulse-dot inline-block h-1.5 w-1.5 rounded-full bg-buy" />
      New filing
    </span>
  );
}

/** The fund has not filed for the newest quarter yet, so its card shows an older filing. */
function NoFilingBadge({ quarter }: { quarter: string }) {
  return (
    <span className="inline-flex h-[22px] shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-2 text-[11px] font-medium text-muted">
      <svg width="11" height="11" viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <circle cx="8" cy="8" r="6.25" />
        <path d="M8 4.75V8l2 1.5" />
      </svg>
      No {quarterLabel(quarter)} filing
    </span>
  );
}

function RemoveButton({ label, onRemove }: { label: string; onRemove: (keyboard: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={(e) => onRemove(e.detail === 0)}
      aria-label={`Remove ${label} from watchlist`}
      className="press -mr-2 -mt-2 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-text"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  );
}

// ---------------------------------------------------------------- funds

export function FundWatchCard({ slug, fund, fresh, latestQuarter, onRemove }: {
  slug: string;
  fund: WatchFund | undefined;
  fresh: boolean;
  /** the newest quarter in the data, to flag funds whose last filing is older */
  latestQuarter: string;
  onRemove: (keyboard: boolean) => void;
}) {
  const { data, error } = useData<FundQuarterDetail>(fund ? `fund/${slug}/${fund.lq}.json` : null);

  if (!fund) {
    return (
      <Card className="flex items-start justify-between gap-4 p-5 sm:p-6">
        <div>
          <div className="text-[15px] font-medium text-text">{slug}</div>
          <p className="mt-1 text-[13px] text-muted">This fund is no longer tracked.</p>
        </div>
        <RemoveButton label={slug} onRemove={onRemove} />
      </Card>
    );
  }

  const change = fund.psv ? fund.sv / fund.psv - 1 : null;
  const hasOptionValue = fund.v > fund.sv * 1.001;
  const top: (Move & { c: MoveKind })[] = data
    ? KINDS.flatMap((c) => data.moves[c].map((m) => ({ ...m, c })))
        .sort((a, b) => Math.abs(b.vd) - Math.abs(a.vd))
        .slice(0, 3)
    : [];

  return (
    <Card as="article" aria-label={fund.name} className="flex h-full flex-col p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <FundAvatar initials={fund.initials} />
        <div className="min-w-0 flex-1">
          <Link href={`/fund/${slug}/`} className="block truncate text-[15px] font-semibold text-text hover:underline hover:underline-offset-4">
            {fund.name}
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-muted">
            <span className="truncate">{fund.manager}</span>
            <StyleTag style={fund.style} />
            {fresh && <NewFilingBadge />}
            {fund.lq < latestQuarter && <NoFilingBadge quarter={latestQuarter} />}
          </div>
        </div>
        <RemoveButton label={fund.name} onRemove={onRemove} />
      </div>

      <div className="mt-6">
        <Label>Stock portfolio · {quarterLabel(fund.lq)}</Label>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="fig text-[28px] font-medium leading-none tracking-[-0.02em] text-text">{money(fund.sv)}</span>
          {hasOptionValue && (
            <span className="text-[12px] text-muted">
              <span className="num">{money(fund.v)}</span> incl. <Term term="options">options</Term>
            </span>
          )}
        </div>
        <div className="mt-2 text-[12px] text-muted">
          <span className="num">{count(fund.n)}</span> stock {fund.n === 1 ? "position" : "positions"} · <span className="whitespace-nowrap">filed {date(fund.f)}</span>
          {change !== null && fund.pq && (
            <>
              {" "}
              ·{" "}
              <span className="whitespace-nowrap">
                <span className="num">{signedPct(change)}</span> vs {quarterLabel(fund.pq)}
              </span>
            </>
          )}
        </div>
      </div>

      <div className="mt-6 border-t border-border pt-5">
        <Label>What changed in the newest filing</Label>
        {error ? (
          <p className="mt-3 text-[13px] text-muted">Couldn&apos;t load this filing. Try again later.</p>
        ) : !data ? (
          <>
            <Skeleton className="mt-3 h-[52px]" />
            <Skeleton className="mt-4 h-[84px]" />
          </>
        ) : !data.moveCounts ? (
          <p className="mt-3 text-[13px] text-muted">This is the first filing we track for this fund, so there&apos;s nothing to compare yet.</p>
        ) : (
          <>
            <dl className="mt-3 grid grid-cols-4 gap-2">
              {KINDS.map((c) => (
                <div key={c} className="min-w-0">
                  <dt className="sr-only">{{ NEW: "New positions", ADD: "Added to", TRIM: "Trimmed", EXIT: "Exited" }[c]}</dt>
                  <dd>
                    <div className={cx("fig text-[20px] font-medium leading-none tracking-[-0.02em] sm:text-[22px]", data.moveCounts![c as ChangeType] ? "text-text" : "text-muted")}>
                      {count(data.moveCounts![c as ChangeType])}
                    </div>
                    <ChangeChip c={c} className="mt-2" />
                  </dd>
                </div>
              ))}
            </dl>
            {top.length > 0 ? (
              <ul className="mt-5 divide-y divide-border" aria-label="Three largest moves by dollar value">
                {top.map((m) => (
                  <li key={`${m.c}-${m.k}`} className="grid grid-cols-[60px_minmax(0,1fr)_auto] items-center gap-3 py-2.5">
                    <ChangeChip c={m.c} className="justify-self-start" />
                    <TickerLink s={m.s} t={m.t} n={m.n} className="text-[13px]" />
                    <span className="num text-right text-[13px] text-text">{signedMoney(m.vd)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-[13px] text-muted">No position changes this quarter.</p>
            )}
          </>
        )}
      </div>

      <Link href={`/fund/${slug}/`} className="mt-auto pt-5 text-[13px] font-medium text-muted hover:text-text">
        Open the full portfolio →
      </Link>
    </Card>
  );
}

// ---------------------------------------------------------------- stocks

export function StockWatchCard({ slug, funds, isFresh, onRemove }: {
  slug: string;
  funds: Map<string, WatchFund>;
  isFresh: (d: string | null | undefined) => boolean;
  onRemove: (keyboard: boolean) => void;
}) {
  const { data, error } = useData<StockFile>(`stock/${slug}.json`);

  if (error) {
    return (
      <Card className="flex items-start justify-between gap-4 p-5 sm:p-6">
        <div>
          <div className="num text-[15px] font-semibold text-text">{slug.toUpperCase()}</div>
          <p className="mt-1 text-[13px] text-muted">Couldn&apos;t load this stock. It may no longer be held by any tracked fund.</p>
        </div>
        <RemoveButton label={slug.toUpperCase()} onRemove={onRemove} />
      </Card>
    );
  }
  if (!data) return <Skeleton className="h-[260px]" />;

  const own = data.ownership;
  const last = own[own.length - 1];
  const prev = own.length > 1 ? own[own.length - 2] : null;
  const label = data.t || data.n;

  // "New filing": a fund that held it now or last quarter filed its newest report recently.
  const involved = new Set([...(last ? data.holders[last.q] ?? [] : []), ...(prev ? data.holders[prev.q] ?? [] : [])].map((h) => h.f));
  const fresh = !!last && [...involved].some((f) => {
    const x = funds.get(f);
    return x && x.lq === last.q && isFresh(x.f);
  });

  const delta = last && prev ? last.holders - prev.holders : null;
  const total = last ? last.buyers + last.sellers : 0;

  return (
    <Card as="article" aria-label={label} className="flex h-full flex-col p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <Link href={`/stock/${slug}/`} className="flex min-w-0 items-baseline gap-2 hover:underline hover:underline-offset-4">
            {data.t && <span className="num text-[17px] font-semibold text-text">{data.t}</span>}
            <span className={cx("truncate", data.t ? "text-[13px] text-muted" : "text-[15px] font-semibold text-text")}>{data.n}</span>
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-muted">
            <span className="truncate">{data.sector ?? "Sector not classified"}</span>
            {fresh && <NewFilingBadge />}
          </div>
        </div>
        <RemoveButton label={label} onRemove={onRemove} />
      </div>

      {!last ? (
        <p className="mt-6 text-[13px] text-muted">No tracked fund has reported this stock yet.</p>
      ) : (
        <>
          <div className="mt-6">
            <Label>Funds holding it · {quarterLabel(last.q)}</Label>
            <div className="mt-2 flex items-baseline gap-3">
              <span className="fig text-[28px] font-medium leading-none tracking-[-0.02em] text-text">{last.holders}</span>
              {delta !== null && prev && (
                <span className="text-[13px] text-muted">
                  <span className={cx("font-medium", delta > 0 ? "text-buy" : delta < 0 ? "text-sell" : "text-muted")}>
                    {delta > 0 ? (
                      <>
                        <span aria-hidden>▲ </span>Up <span className="num">{delta}</span>
                      </>
                    ) : delta < 0 ? (
                      <>
                        <span aria-hidden>▼ </span>Down <span className="num">{-delta}</span>
                      </>
                    ) : (
                      "Unchanged"
                    )}
                  </span>{" "}
                  from <span className="num">{prev.holders}</span> in {quarterLabel(prev.q)}
                </span>
              )}
            </div>
            <div className="mt-2 text-[12px] text-muted">
              <span className="num">{money(last.value)}</span> held in total · <span className="num">{count(last.shares)}</span> shares
            </div>
          </div>

          <div className="mt-6 border-t border-border pt-5">
            <Label>Buyers vs sellers · {quarterLabel(last.q)}</Label>
            {total === 0 ? (
              <p className="mt-3 text-[13px] text-muted">No tracked fund changed its position this quarter.</p>
            ) : (
              <>
                <div className="mt-3 flex items-baseline justify-between gap-4 text-[13px]">
                  <span className="text-buy">
                    ▲ <span className="num font-medium">{last.buyers}</span> bought
                    {last.new > 0 && <span className="text-muted"> · <span className="num">{last.new}</span> new</span>}
                  </span>
                  <span className="text-right text-sell">
                    {last.exits > 0 && <span className="text-muted"><span className="num">{last.exits}</span> exited · </span>}
                    <span className="num font-medium">{last.sellers}</span> sold ▼
                  </span>
                </div>
                <div aria-hidden className="mt-2 flex h-[6px] gap-[2px] overflow-hidden rounded-full">
                  {last.buyers > 0 && <span className="h-full rounded-full bg-buy" style={{ width: `${(last.buyers / total) * 100}%` }} />}
                  {last.sellers > 0 && <span className="h-full flex-1 rounded-full bg-sell" />}
                </div>
              </>
            )}
          </div>
        </>
      )}

      <Link href={`/stock/${slug}/`} className="mt-auto pt-5 text-[13px] font-medium text-muted hover:text-text">
        See every holder →
      </Link>
    </Card>
  );
}
