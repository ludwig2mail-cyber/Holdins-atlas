// Editorial building blocks for the About page: one narrow reading column, generous rhythm,
// numbered section heads. Server components (no client JS of their own).
// (ui.tsx is a client module, so its plain helpers can't be called here; a local join instead)
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Section({ id, n, title, children }: { id: string; n: number; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="scroll-mt-24 border-t border-border pt-12 first:border-t-0 first:pt-0">
      <div className="num mb-3 text-[12px] text-faint" aria-hidden>
        {String(n).padStart(2, "0")}
      </div>
      <h2 id={id} className="text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-text">
        {title}
      </h2>
      <div className="mt-5 space-y-5 text-[16px] leading-[1.75] text-muted [&_strong]:font-medium [&_strong]:text-text">{children}</div>
    </section>
  );
}

export function P({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={className}>{children}</p>;
}

export function List({ items }: { items: { title: React.ReactNode; body: React.ReactNode }[] }) {
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-[14px] border border-border bg-surface">
      {items.map((it, i) => (
        <li key={i} className="px-5 py-4 text-[15px] leading-relaxed">
          <div className="font-medium text-text">{it.title}</div>
          <div className="mt-1 text-muted">{it.body}</div>
        </li>
      ))}
    </ul>
  );
}

export function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <ol className="space-y-4">
      {items.map((it, i) => (
        <li key={i} className="grid grid-cols-[28px_minmax(0,1fr)] gap-3 text-[15px] leading-relaxed">
          <span aria-hidden className="num mt-[2px] inline-flex h-6 w-6 items-center justify-center rounded-full border border-border text-[12px] text-text">
            {i + 1}
          </span>
          <span>{it}</span>
        </li>
      ))}
    </ol>
  );
}

/** Figures in a quiet grid: big number, small muted label. */
export function Facts({ items, className }: { items: { label: React.ReactNode; value: React.ReactNode; sub?: React.ReactNode }[]; className?: string }) {
  return (
    <dl className={cx("grid grid-cols-1 gap-px overflow-hidden rounded-[14px] border border-border bg-border sm:grid-cols-3", className)}>
      {items.map((it, i) => (
        <div key={i} className="bg-surface px-5 py-4 sm:py-5">
          <dt className="text-[12px] font-medium uppercase tracking-[0.06em] text-muted">{it.label}</dt>
          <dd className="fig mt-2 text-[20px] font-medium leading-tight tracking-[-0.02em] text-text sm:text-[22px]">{it.value}</dd>
          {it.sub && <dd className="mt-1 text-[12px] leading-snug text-muted">{it.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}

export function Aside({ children }: { children: React.ReactNode }) {
  return <div className="rounded-[14px] border border-border bg-surface-2 px-5 py-4 text-[14px] leading-relaxed text-muted">{children}</div>;
}
