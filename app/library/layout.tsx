import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Library — BURP",
  description: "Teachings, reflections, poems and videos from the BURP community.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
