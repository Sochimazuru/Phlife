import type { Metadata } from "next";

export const metadata: Metadata = { title: "Report a problem · PHLife", robots: { index: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
