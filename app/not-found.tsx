import Link from "next/link";

export default function NotFound() {
  return (
    <section>
      <h1>There&apos;s nothing here</h1>
      <p className="mt-3 text-soft">The address may have a typo, or the page is gone.</p>
      <Link href="/" className="btn mt-6">Go to Relay</Link>
    </section>
  );
}
