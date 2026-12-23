"use client";

import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { CallList } from "@/components/CallList";
import { SignedIn } from "@/components/SignedIn";

/** On a wide screen the list stays next to the call that's open. Elsewhere it's a page of its own. */
export default function CallsLayout({ children }: { children: React.ReactNode }) {
  const open = usePathname().startsWith("/calls/");
  return (
    <SignedIn>
      <div className={open ? "xl:grid xl:grid-cols-[20rem_minmax(0,1fr)] xl:gap-10" : ""}>
        <div className={open ? "sticky top-0 -my-10 hidden h-dvh overflow-y-auto border-r border-line py-10 pr-5 [scrollbar-width:thin] xl:block" : ""}>
          <Suspense><CallList beside={open} /></Suspense>
        </div>
        <div className="min-w-0 max-w-4xl">{children}</div>
      </div>
    </SignedIn>
  );
}
