import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";
import { AccountProvider } from "@/components/AccountProvider";
import { Header } from "@/components/Header";
import { Main } from "@/components/Main";
import { TabBar } from "@/components/TabBar";
import { IN_APP, START_SCRIPT } from "@/lib/store-app";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

const body = Figtree({ subsets: ["latin"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "Relay: the calls you don't want to make",
  description: "Tell Relay what you need. An AI assistant makes the phone call and reports back.",
  openGraph: { type: "website", siteName: "Relay" },
  twitter: { card: "summary_large_image" },
};

// The page reaches under a phone's notch and home bar. The colors do, and the words stay clear of them.
export const viewport: Viewport = { viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={body.variable} suppressHydrationWarning>{/* The script below sets data-theme before React starts. */}
      <body className="flex min-h-screen flex-col">
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {IN_APP && <script dangerouslySetInnerHTML={{ __html: START_SCRIPT }} />}
        <AccountProvider>
          <Header />
          <Main>{children}</Main>
          <TabBar />
        </AccountProvider>
      </body>
    </html>
  );
}
