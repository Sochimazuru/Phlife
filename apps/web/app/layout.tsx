import type { Metadata, Viewport } from "next";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/libre-franklin";
import "./globals.css";

export const metadata: Metadata = {
  title: "PHLife — make a life in Port Harcourt",
  description: "A free multiplayer life game set in a fictional Port Harcourt. Explore the city, meet people, build a career and make a home of your own.",
  applicationName: "PHLife",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0d1421",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NG">
      <body>{children}</body>
    </html>
  );
}
