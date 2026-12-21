import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

// Self-hosted by Next at build time: no request to Google from the visitor's browser.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: "DocDesk: answers from your documents",
  description: "Upload documents, ask questions in plain language, and get short answers that cite the exact passage.",
};

export const viewport: Viewport = { themeColor: "#4f46e5" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="h-dvh overflow-hidden bg-slate-50 font-sans text-slate-900 antialiased">{children}</body>
    </html>
  );
}
