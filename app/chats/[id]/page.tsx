import { Suspense } from "react";
import { ChatPage } from "@/components/ChatPage";
import { IN_APP } from "@/lib/store-app";

/** The phone apps have one file for every chat. The website makes each page when someone opens it. */
export const generateStaticParams = () => (IN_APP ? [{ id: "open" }] : []);

export default function Page() {
  return <Suspense><ChatPage /></Suspense>;
}
