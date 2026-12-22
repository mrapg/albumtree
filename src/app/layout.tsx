import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AlbumTree — Nested Albums & Smart Search for Google Photos",
  description:
    "Open-source Google Photos wrapper with infinite nested sub-albums, guest share links, EXIF filters, Gemini AI visual search, and people tagging.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="font-sans antialiased min-h-screen">{children}</body>
    </html>
  );
}
