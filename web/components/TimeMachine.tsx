"use client";
// Scrub through quarters; charts bound to the value morph between quarters.
// Play walks the whole history in ~15 seconds, then stops on the latest quarter.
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
  const stepMs = Math.max(250, Math.round(15000 / Math.max(1, quarters.length)));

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
  const years = Array.from(new Set(quarters.map((q) => q.slice(0, 4))));

  return (
    <div className={cx("flex items-center gap-4", className)}>
      <button
        type="button"
        onClick={() => setPlaying((p) => !p)}
        aria-label={playing ? "Pause time machine" : "Play through every quarter"}
        className="press flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent"
      >
        {playing ? (
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><rect x="2" y="1.5" width="3" height="9" rx="1" fill="currentColor" /><rect x="7" y="1.5" width="3" height="9" rx="1" fill="currentColor" /></svg>
        ) : (
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M3 1.8v8.4a.6.6 0 0 0 .9.5l7-4.2a.6.6 0 0 0 0-1L3.9 1.3a.6.6 0 0 0-.9.5z" fill="currentColor" /></svg>
        )}
      </button>
      <div className="relative min-w-0 flex-1 pb-5">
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
        <div className="pointer-events-none absolute inset-x-0 top-6 flex justify-between text-[11px] text-faint" aria-hidden>
          {years.filter((_, k) => k % 2 === 0 || years.length < 7).map((y) => (
            <span key={y} className="num">{y}</span>
          ))}
        </div>
      </div>
      <div className="num w-[68px] shrink-0 text-right text-[14px] font-medium text-text" aria-live="polite">{quarterLabel(value)}</div>
      <style>{`
        .tm-range{appearance:none;height:20px;background:transparent;cursor:pointer}
        .tm-range::-webkit-slider-runnable-track{height:4px;border-radius:4px;background:linear-gradient(to right,var(--accent) var(--pos),var(--surface-3) var(--pos))}
        .tm-range::-moz-range-track{height:4px;border-radius:4px;background:linear-gradient(to right,var(--accent) var(--pos),var(--surface-3) var(--pos))}
        .tm-range::-webkit-slider-thumb{appearance:none;width:16px;height:16px;margin-top:-6px;border-radius:50%;background:var(--text);border:3px solid var(--bg);box-shadow:0 0 0 1px var(--border-strong);transition:transform 160ms var(--ease-out)}
        .tm-range::-moz-range-thumb{width:12px;height:12px;border-radius:50%;background:var(--text);border:3px solid var(--bg)}
        .tm-range:active::-webkit-slider-thumb{transform:scale(1.15)}
      `}</style>
    </div>
  );
}
