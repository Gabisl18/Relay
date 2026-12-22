import type { Metadata } from "next";
import { Figtree } from "next/font/google";
import { AccountProvider } from "@/components/AccountProvider";
import { Header } from "@/components/Header";
import { Main } from "@/components/Main";
import "./globals.css";

const body = Figtree({ subsets: ["latin"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "Relay: the calls you don't want to make",
  description: "Tell Relay what you need. An AI assistant makes the phone call and reports back.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={body.variable}>
      <body className="flex min-h-screen flex-col">
        <AccountProvider>
          <Header />
          <Main>{children}</Main>
        </AccountProvider>
      </body>
    </html>
  );
}
