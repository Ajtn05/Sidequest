import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const barlowCondensed = localFont({
  src: "../public/fonts/font-4.ttf",
  weight: "900",
  style: "normal",
  display: "swap",
  variable: "--font-display",
});

const dmSans = localFont({
  src: [
    { path: "../public/fonts/font-5.ttf", weight: "400", style: "normal" },
    { path: "../public/fonts/font-6.ttf", weight: "500", style: "normal" },
    { path: "../public/fonts/font-7.ttf", weight: "600", style: "normal" },
    { path: "../public/fonts/font-8.ttf", weight: "700", style: "normal" },
  ],
  display: "swap",
  variable: "--font-body",
});

export const metadata: Metadata = {
  title: "Sidequest",
  description:
    "A little love. A lot of side quests. Your private two-player world with shared missions and an opt-in live map.",
  icons: { icon: "/icon.svg" },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f7f1e8",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${barlowCondensed.variable} ${dmSans.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}
