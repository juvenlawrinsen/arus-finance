import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Arus — Personal Finance & Cashflow Forecasting",
  description:
    "Editorial financial ledger with multi-account transfers, smart CSV import, budgeting, and interactive cashflow forecasting.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-canvas text-ink antialiased">{children}</body>
    </html>
  );
}
