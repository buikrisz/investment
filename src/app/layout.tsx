import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "folio. — Befektetési portfólió",
  description: "Állampapírok, részvények és kriptoeszközök portfólió áttekintése.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="hu" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
