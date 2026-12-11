import type { Metadata, Viewport } from "next";

import { GeistSans } from "geist/font/sans";
import {
  GeistSerif,
  GeistSerifHeart,
  GeistSerifRegular,
  GeistSerifSquare,
  GeistSerifTriangle
} from "geist/font/serif";

import "./globals.css";
import { Sidebar } from "@/components/Sidebar";
import { Toaster } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";

const fontVariables = cn(
  GeistSans.variable,
  GeistSerif.variable,
  GeistSerifRegular.variable,
  GeistSerifSquare.variable,
  GeistSerifTriangle.variable,
  GeistSerifHeart.variable
);

export const metadata: Metadata = {
  title: "Shipnote",
  description:
    "Turn your OpenCode sessions and GitHub commits into a high-signal LinkedIn post."
};

export const viewport: Viewport = {
  colorScheme: "light",
  themeColor: "#ffffff"
};

export default function RootLayout({
  children
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={fontVariables}>
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:ring-2 focus:ring-ring"
        >
          Skip to content
        </a>
        <div className="flex min-h-screen flex-col md:flex-row">
          <Sidebar />
          <main
            id="main"
            tabIndex={-1}
            className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 md:py-10"
          >
            {children}
          </main>
        </div>
        <Toaster position="bottom-right" />
      </body>
    </html>
  );
}
