import type { Metadata } from "next";

import { Suspense } from "react";
import { Geist } from "next/font/google";
import { ThemeProvider } from "next-themes";

import { Navbar } from "@/components/navbar";

import "./globals.css";

const defaultUrl = process.env.VERCEL_URL
  ? `https://${process.env.VERCEL_URL}`
  : "https://events.sliitsesc.org";

export const metadata: Metadata = {
  metadataBase: new URL(defaultUrl),
  title: "SESC Events Portal",
  description: "SESC Events Portal",
};

const geistSans = Geist({
  variable: "--font-geist-sans",
  display: "swap",
  subsets: ["latin"],
});

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${geistSans.className} antialiased`}>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <div className="min-h-screen flex flex-col">
            <Suspense fallback={null}>
              <Navbar />
            </Suspense>
            <div className="flex-1 flex flex-col">{children}</div>
          </div>
        </ThemeProvider>
      </body>
    </html>
  );
}
