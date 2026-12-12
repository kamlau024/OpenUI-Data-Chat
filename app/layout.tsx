import type { Metadata } from "next";
import { Geist_Mono, Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "OpenUIDataChat — chat with 100,000 online orders",
  description:
    "Ask plain-English questions about 100,000 real orders from Brazilian online stores and get charts and tables back, with the SQL behind every answer. Built with Next.js, OpenUI and DuckDB.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html className={`${inter.variable} ${geistMono.variable} h-full antialiased`} lang="en">
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
