/** The same shape as app/icon.svg, in colors that show on dark green. */
export function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="size-7" aria-hidden="true">
      <path d="M8 4h16a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H13l-8 5V9a5 5 0 0 1 3-5z" className="fill-white" />
      <path d="M12 19V9h5a3 3 0 0 1 0 6h-5m4 0 4 4" className="fill-none stroke-pine-dark" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
