"use client";
// Scrub through quarters; charts bound to the value morph between quarters.
// Play walks the whole history in ~15 seconds (longer for long histories, so every quarter settles), then stops on the latest.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { quarterLabel } from "@/lib/format";
import { cx } from "./ui";

export default function TimeMachine({ quarters, value, onChange, className }: {
  quarters: string[];
  value: string;
  onChange: (q: string) => void;
  className?: string;
}) {
  const [playing, setPlaying] = useState(false);
  const i = Math.max(0, quarters.indexOf(value));
  const iRef = useRef(i);
  useLayoutEffect(() => {
    iRef.current = i;
  });
  // Each quarter must outlast the 500ms chart morph (plus a short hold), or tiles never settle while playing.
  const stepMs = Math.max(700, Math.round(15000 / Math.max(1, quarters.length)));

  useEffect(() => {
    if (!playing) return;
    if (iRef.current >= quarters.length - 1) onChange(quarters[0]);
    const id = setInterval(() => {
      const next = iRef.current + 1;
      if (next >= quarters.length) {
        setPlaying(false);
        return;
      }
      onChange(quarters[next]);
    }, stepMs);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, quarters, stepMs]);

  const pctPos = quarters.length > 1 ? (i / (quarters.length - 1)) * 100 : 100;
  // Year ticks sit exactly under the slider position of each year's Q1 (thumb is 16px, so the track is inset 8px).
  const ticks = quarters.map((q, k) => ({ y: q.slice(0, 4), k })).filter((t) => quarters[t.k].endsWith("Q1"));
  const every = ticks.length > 6 ? 2 : 1;
  const shownTicks = ticks.filter((t) => +t.y % every === 0);

  return (
    <div className={cx("flex items-center gap-4", className)}>
      <button
        type="button"
        onClick={() => setPlaying((p) => !p)}
        aria-label={playing ? "Pause time machine" : "Play through every quarter"}
        className="press flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent"
      >
        {playing ? (
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><rect x="2" y="1.5" width="3" height="9" rx="1" fill="currentColor" /><rect x="7" y="1.5" width="3" height="9" rx="1" fill="currentColor" /></svg>
        ) : (
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M3 1.8v8.4a.6.6 0 0 0 .9.5l7-4.2a.6.6 0 0 0 0-1L3.9 1.3a.6.6 0 0 0-.9.5z" fill="currentColor" /></svg>
        )}
      </button>
      <div className="relative min-w-0 flex-1 pb-4">
        <input
          type="range"
          min={0}
          max={quarters.length - 1}
          step={1}
          value={i}
          onChange={(e) => {
            setPlaying(false);
            onChange(quarters[+e.target.value]);
          }}
          aria-label="Quarter"
          aria-valuetext={quarterLabel(value)}
          className="tm-range w-full"
          style={{ ["--pos" as string]: `${pctPos}%` }}
        />
        <div className="pointer-events-none absolute inset-x-0 top-[26px] h-4 text-[11px] leading-4 text-faint" aria-hidden>
          {shownTicks.map((t) => (
            <span
              key={t.y}
              className="num absolute -translate-x-1/2"
              style={{ left: `calc(8px + (100% - 16px) * ${quarters.length > 1 ? t.k / (quarters.length - 1) : 0})` }}
            >
              {t.y}
            </span>
          ))}
        </div>
      </div>
      <div className="num w-[68px] shrink-0 text-right text-[14px] font-medium text-text" aria-live="polite">{quarterLabel(value)}</div>
      <style>{`
        .tm-range{display:block;appearance:none;height:28px;background:transparent;cursor:pointer}
        .tm-range::-webkit-slider-runnable-track{height:4px;border-radius:4px;background:linear-gradient(to right,var(--accent) var(--pos),var(--surface-3) var(--pos))}
        .tm-range::-moz-range-track{height:4px;border-radius:4px;background:linear-gradient(to right,var(--accent) var(--pos),var(--surface-3) var(--pos))}
        .tm-range::-webkit-slider-thumb{appearance:none;width:16px;height:16px;margin-top:-6px;border-radius:50%;background:var(--text);border:3px solid var(--bg);box-shadow:0 0 0 1px var(--border-strong);transition:transform 160ms var(--ease-out)}
        .tm-range::-moz-range-thumb{width:12px;height:12px;border-radius:50%;background:var(--text);border:3px solid var(--bg)}
        .tm-range:active::-webkit-slider-thumb{transform:scale(1.15)}
        .tm-range:focus-visible{outline:none}
        .tm-range:focus-visible::-webkit-slider-thumb{box-shadow:0 0 0 2px var(--bg),0 0 0 4px var(--accent)}
        .tm-range:focus-visible::-moz-range-thumb{box-shadow:0 0 0 2px var(--bg),0 0 0 4px var(--accent)}
      `}</style>
    </div>
  );
}
