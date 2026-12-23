/** A page of text, such as the privacy page. */
export function Article({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <article className="max-w-2xl space-y-4 [&_a]:text-leaf [&_a]:underline [&_h2]:pt-4 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
      <h1>{title}</h1>
      <p className="text-soft">Last changed: {updated}</p>
      {children}
    </article>
  );
}

const email = process.env.NEXT_PUBLIC_SUPPORT_EMAIL;
export const Contact = () => email
  ? <p>Write to <a href={`mailto:${email}`}>{email}</a>, or use <strong>Write to us</strong> in Settings.</p>
  : <p>Sign in, open <strong>Settings</strong> and choose <strong>Write to us</strong>.</p>;
