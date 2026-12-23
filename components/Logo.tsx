const COLORS = { dark: ["fill-white", "stroke-pine-dark"], menu: ["fill-menu-button", "stroke-on-menu-button"], page: ["fill-leaf", "stroke-paper"] };

/** The same shape as app/icon.svg. `on` is what it stands on: a dark green area, the menu or the page. */
export function Logo({ on = "dark", className = "size-7" }: { on?: keyof typeof COLORS; className?: string }) {
  const [fill, stroke] = COLORS[on];
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path d="M8 4h16a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H13l-8 5V9a5 5 0 0 1 3-5z" className={fill} />
      <path d="M12 19V9h5a3 3 0 0 1 0 6h-5m4 0 4 4" className={`fill-none ${stroke}`} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
