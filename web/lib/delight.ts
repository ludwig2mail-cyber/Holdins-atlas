"use client";
// Small moments: a one-time confetti burst and 1200×630 share-card export.
import { readLS, writeLS } from "./state";

/** Confetti only once per key, ever; skipped entirely for reduced motion. */
export function confettiOnce(key: string, origin?: { x: number; y: number }) {
  const seen = readLS<string[]>("atlas.confetti", []);
  if (seen.includes(key)) return;
  writeLS("atlas.confetti", [...seen, key]);
  burst(origin);
}

export function burst(origin?: { x: number; y: number }) {
  if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const canvas = document.createElement("canvas");
  const dpr = window.devicePixelRatio || 1;
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  Object.assign(canvas.style, { position: "fixed", inset: "0", width: "100vw", height: "100vh", pointerEvents: "none", zIndex: "200" });
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(dpr, dpr);
  const cs = getComputedStyle(document.documentElement);
  const colors = ["--accent", "--buy", "--text"].map((v) => cs.getPropertyValue(v).trim());
  const ox = origin?.x ?? innerWidth / 2;
  const oy = origin?.y ?? innerHeight / 3;
  const parts = Array.from({ length: 70 }, (_, i) => {
    const a = (i / 70) * Math.PI * 2 + Math.random() * 0.3;
    const sp = 4 + Math.random() * 7;
    return { x: ox, y: oy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 4, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
      w: 5 + Math.random() * 4, h: 3 + Math.random() * 3, c: colors[i % colors.length] };
  });
  const start = performance.now();
  const tick = (now: number) => {
    const t = now - start;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ctx.globalAlpha = Math.max(0, 1 - t / 1400);
    for (const p of parts) {
      p.vy += 0.22;
      p.vx *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (t < 1400) requestAnimationFrame(tick);
    else canvas.remove();
  };
  requestAnimationFrame(tick);
}

/** Render a DOM node (designed at 1200×630) to PNG and download it. */
export async function downloadCard(node: HTMLElement, filename: string) {
  const { toPng } = await import("html-to-image");
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  const url = await toPng(node, { width: 1200, height: 630, pixelRatio: 1, backgroundColor: bg, cacheBust: true });
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".png") ? filename : `${filename}.png`;
  a.click();
}
