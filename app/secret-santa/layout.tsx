import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Secret Santa — BURP",
  description: "Find out who you're gifting this Christmas.",
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
