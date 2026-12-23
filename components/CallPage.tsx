"use client";

import { CallView } from "@/components/CallView";
import { SignedIn } from "@/components/SignedIn";
import { usePageId } from "@/lib/page-id";

export function CallPage() {
  const id = usePageId();
  return <SignedIn><CallView key={id} id={id} /></SignedIn>;
}
