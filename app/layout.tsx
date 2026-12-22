import type { Metadata } from "next";
import { Figtree } from "next/font/google";
import { AccountProvider } from "@/components/AccountProvider";
import { Header } from "@/components/Header";
import "./globals.css";

const body = Figtree({ subsets: ["latin"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "Relay: the calls you don't want to make",
  description: "Tell Relay what you need. An AI assistant makes the phone call and reports back.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={body.variable}>
      <body>
        <AccountProvider>
          <Header />
          <main className="mx-auto max-w-4xl px-4 py-10">{children}</main>
        </AccountProvider>
      </body>
    </html>
  );
}
