import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Secret Santa — BURP",
  description: "Join the BURP Secret Santa and find out who you're gifting.",
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
