import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLibraryItems } from "@/lib/library-actions";
import { LIBRARY_TYPES } from "@/lib/library-format";
import LibraryShell, { LibraryEmpty } from "@/components/library/LibraryShell";
import { PieceList } from "@/components/library/LibraryCards";

interface PageProps {
  params: Promise<{ type: string }>;
  searchParams: Promise<{ topic?: string | string[] }>;
}

export const revalidate = 0; // Fresh dynamic queries on every filter shift

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { type } = await params;
  const info = LIBRARY_TYPES.find((t) => t.id === type);
  return info ? { title: `${info.name} — BURP Library`, description: info.desc } : {};
}

export default async function CollectionPage({ params, searchParams }: PageProps) {
  const [{ type }, { topic: rawTopic }] = await Promise.all([params, searchParams]);
  const info = LIBRARY_TYPES.find((t) => t.id === type);
  if (!info) notFound();

  const topic = Array.isArray(rawTopic) ? rawTopic[0] : rawTopic;
  const all = await getLibraryItems();
  const ofType = all.filter((i) => i.type === info.id);
  const items = topic ? ofType.filter((i) => i.topic === topic) : ofType;

  // Only offer topics that lead somewhere
  const counts = new Map<string, number>();
  ofType.forEach((i) => counts.set(i.topic, (counts.get(i.topic) ?? 0) + 1));
  const topics = [...counts].sort(([a], [b]) => a.localeCompare(b));

  const base = `/library/type/${info.id}`;
  const filters = [
    { name: "All topics", href: base, count: ofType.length, active: !topic },
    ...topics.map(([name, count]) => ({
      name,
      href: `${base}?topic=${encodeURIComponent(name)}`,
      count,
      active: topic === name,
    })),
  ];

  return (
    <LibraryShell items={all} active={info.id}>
      <div className={topics.length > 1 ? "grid gap-8 lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-16" : "max-w-4xl"}>
        {topics.length > 1 && (
          <nav
            aria-label="Topics"
            className="-mx-4 sm:mx-0 px-4 sm:px-0 flex gap-2 overflow-x-auto lg:flex-col lg:gap-0 lg:overflow-visible lg:sticky lg:top-8 lg:self-start [scrollbar-width:none]"
          >
            {filters.map((f) => (
              <Link
                key={f.name}
                href={f.href}
                scroll={false}
                aria-current={f.active ? "true" : undefined}
                className={`flex shrink-0 items-center justify-between gap-2 whitespace-nowrap rounded-full border px-4 py-2 text-sm transition-colors lg:rounded-lg lg:border-transparent lg:px-3 ${
                  f.active
                    ? "border-gold-soft bg-gold-wash font-semibold text-ink"
                    : "border-stone-edge text-stone hover:text-ink"
                }`}
              >
                {f.name}
                <span className="text-xs font-normal tabular-nums">{f.count}</span>
              </Link>
            ))}
          </nav>
        )}

        <div className="min-w-0">
          {items.length ? (
            <PieceList items={items} />
          ) : (
            <LibraryEmpty
              message={topic ? `No ${info.name.toLowerCase()} on ${topic} yet.` : `No ${info.name.toLowerCase()} yet.`}
              href={`/library/submit?type=${info.id}${topic ? `&topic=${encodeURIComponent(topic)}` : ""}`}
              action="Add the first one"
            />
          )}
        </div>
      </div>
    </LibraryShell>
  );
}
