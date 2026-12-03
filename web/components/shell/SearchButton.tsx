"use client";
// Opens the command palette from anywhere (the palette listens for "atlas:search").
export default function SearchButton({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event("atlas:search"))} className={className}>
      {children}
    </button>
  );
}
