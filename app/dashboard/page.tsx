"use client";

import { ChatBox } from "@/components/ChatBox";
import { SignedIn } from "@/components/SignedIn";

export default function Dashboard() {
  return <SignedIn><ChatBox /></SignedIn>;
}
