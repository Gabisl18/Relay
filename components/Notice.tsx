export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-lg border border-signal/40 bg-signal/5 px-4 py-3 text-signal">
      {children}
    </p>
  );
}
