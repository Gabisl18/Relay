"use client";

const RELOAD = / ?Reload the page( to try again)?\./;

/** Something went wrong. When reloading helps, it has a button for that, because the phone apps have no reload button of their own. */
export function Notice({ children }: { children: React.ReactNode }) {
  const reload = typeof children === "string" && RELOAD.test(children);
  return (
    <div role="alert" className="rounded-lg border border-signal/40 bg-signal/5 px-4 py-3 text-signal">
      {reload ? <>{children.replace(RELOAD, "")} <button className="font-medium underline" onClick={() => window.location.reload()}>Try again</button></> : children}
    </div>
  );
}
