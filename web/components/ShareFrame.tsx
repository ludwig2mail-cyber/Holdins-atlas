"use client";
// Branded 1200×630 social card. Rendered off-screen, captured with lib/delight.downloadCard().
// Usage: const ref = useRef<HTMLDivElement>(null); <ShareFrame ref={ref} ...>{content}</ShareFrame>;
//        <ShareButton target={ref} filename="..." />
import { forwardRef, useState } from "react";
import { downloadCard } from "@/lib/delight";
import { cx } from "./ui";

export const ShareFrame = forwardRef<HTMLDivElement, { eyebrow: string; footer: string; children: React.ReactNode }>(
  function ShareFrame({ eyebrow, footer, children }, ref) {
    return (
      // Off-screen but laid out, so html-to-image can capture it at full size.
      <div aria-hidden style={{ position: "fixed", left: -10000, top: 0, pointerEvents: "none" }}>
        <div
          ref={ref}
          style={{ width: 1200, height: 630, background: "var(--bg)", color: "var(--text)", fontFamily: "var(--font-geist-sans)" }}
          className="flex flex-col p-[72px]"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <svg width="34" height="34" viewBox="0 0 24 24">
                <rect x="2" y="2" width="9" height="13" rx="2.5" fill="var(--accent)" />
                <rect x="13" y="2" width="9" height="7" rx="2.5" fill="var(--accent)" opacity=".55" />
                <rect x="13" y="11" width="9" height="11" rx="2.5" fill="var(--accent)" opacity=".3" />
                <rect x="2" y="17" width="9" height="5" rx="2.5" fill="var(--accent)" opacity=".75" />
              </svg>
              <span style={{ fontSize: 26, fontWeight: 600 }}>Holdings Atlas</span>
            </div>
            <span style={{ fontSize: 22, color: "var(--muted)" }}>{eyebrow}</span>
          </div>
          <div className="flex min-h-0 flex-1 flex-col justify-center">{children}</div>
          <div style={{ fontSize: 18, color: "var(--muted)" }}>{footer}</div>
        </div>
      </div>
    );
  },
);

export function ShareButton({ target, filename, label = "Share image", className }: {
  target: React.RefObject<HTMLDivElement | null>; filename: string; label?: string; className?: string;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        if (!target.current) return;
        setBusy(true);
        try {
          await downloadCard(target.current, filename);
        } finally {
          setBusy(false);
        }
      }}
      className={cx("press inline-flex h-10 items-center gap-2 rounded-full border border-border px-3.5 text-[12px] font-medium text-muted hover:border-border-strong hover:text-text disabled:opacity-60 sm:h-8 sm:px-3", className)}
    >
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {busy ? "Rendering…" : label}
    </button>
  );
}
