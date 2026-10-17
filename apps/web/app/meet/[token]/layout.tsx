import type { Metadata } from "next";

// Share links are private-ish: keep them out of search engines.
export const metadata: Metadata = { title: "Meet me in PHLife", robots: { index: false, follow: false } };

export default function MeetLayout({ children }: { children: React.ReactNode }) {
  return children;
}
