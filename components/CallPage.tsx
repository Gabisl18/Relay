"use client";

import { CallView } from "@/components/CallView";
import { usePageId } from "@/lib/page-id";

export function CallPage() {
  const id = usePageId();
  return <CallView key={id} id={id} />;
}
