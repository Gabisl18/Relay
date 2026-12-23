import { Suspense } from "react";
import { CallPage } from "@/components/CallPage";
import { IN_APP } from "@/lib/store-app";

/** The phone apps have one file for every call. The website makes each page when someone opens it. */
export const generateStaticParams = () => (IN_APP ? [{ id: "open" }] : []);

export default function Page() {
  return <Suspense><CallPage /></Suspense>;
}
