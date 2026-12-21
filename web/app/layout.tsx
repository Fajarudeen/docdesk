import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DocDesk",
  description: "Ask questions about your documents and get answers with citations.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-stone-50 text-stone-900 antialiased">{children}</body>
    </html>
  );
}
