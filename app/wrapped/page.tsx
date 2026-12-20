import type { Metadata } from "next";
import WrappedClient from "@/components/wrapped/WrappedClient";

export const metadata: Metadata = {
  title: "BURP Wrapped 2026",
  description: "Your year on BURP — the burps, the books and the people. See how 2026 went.",
};

export default function WrappedPage() {
  return <WrappedClient />;
}
