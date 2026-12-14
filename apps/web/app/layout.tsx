import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { TopBar, TopBarSkeleton } from "./_components/top-bar";
import { BuiltWithFooter } from "./_components/ui/built-with";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Runway Radar",
  description: "What your competitors changed this week, and what it does to your runway",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Suspense fallback={<TopBarSkeleton />}>
          <TopBar />
        </Suspense>
        {children}
        <BuiltWithFooter />
      </body>
    </html>
  );
}
