"use client";

import { useParams, useSearchParams } from "next/navigation";
import { IN_APP } from "@/lib/store-app";

/** Which call or chat this page shows. See callPath() for why the app's address is different. */
export function usePageId() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  return IN_APP ? search.get("id") ?? "" : id;
}
