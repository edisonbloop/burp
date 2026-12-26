import type { Metadata } from "next";
import Link from "next/link";
import { getTopics } from "@/lib/library-actions";
import LibrarySubmitForm from "@/components/LibrarySubmitForm";
import SiteNav from "@/components/SiteNav";

export const revalidate = 0; // Fresh dynamic queries on every load

export const metadata: Metadata = {
  title: "Write for the library — BURP",
  description: "Contribute poems, write-ups, devotionals, and long teachings to the Berean Upper Room Platform's spiritual content library.",
};

interface PageProps {
  searchParams: Promise<{ type?: string; topic?: string }>;
}

export default async function LibrarySubmitPage({ searchParams }: PageProps) {
  const resolvedSearchParams = await searchParams;
  const type = resolvedSearchParams.type || "";
  const topic = resolvedSearchParams.topic || "";

  // Pre-fetch all available topic categories in alphabetical order
  const topics = await getTopics();

  return (
    <main className="flex flex-col flex-1 min-h-screen bg-vellum text-ink">
      <SiteNav />
      <div className="w-full max-w-3xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 pb-24">
        <Link href="/library" className="text-sm text-stone hover:text-ink transition-colors">
          ← Library
        </Link>
        <h1
          className="mt-4 mb-8 text-5xl font-bold tracking-tight leading-none"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Add to the library
        </h1>
        <LibrarySubmitForm initialTopics={topics} initialType={type} initialTopic={topic} />
      </div>
    </main>
  );
}
