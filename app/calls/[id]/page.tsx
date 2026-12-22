"use client";

import { useParams } from "next/navigation";
import { CallView } from "@/components/CallView";
import { SignedIn } from "@/components/SignedIn";

export default function CallPage() {
  const { id } = useParams<{ id: string }>();
  return <SignedIn><CallView id={id} /></SignedIn>;
}
