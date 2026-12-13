import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { HighContrastTheme } from "@/components/HighContrast";
import { NetlifyBadgeGuard } from "@/components/NetlifyBadgeGuard";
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
  title: "Shri Sharda Traders ERP",
  description: "Sales, ledgers, and inventory for Shri Sharda Traders.",
  icons: { icon: "/erp-192.png", apple: "/erp-192.png" },
};

export const viewport: Viewport = {
  themeColor: "#420f48",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <NetlifyBadgeGuard />
        <HighContrastTheme />
        {children}
      </body>
    </html>
  );
}
