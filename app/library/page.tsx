import Link from "next/link";
import { getLibraryItems } from "@/lib/library-actions";
import { LIBRARY_TYPES, plainTextOf } from "@/lib/library-format";
import LibraryShell, { LibraryEmpty } from "@/components/library/LibraryShell";
import { CompactRow, LeadCard, StoryRow, VerseCard, VideoCard } from "@/components/library/LibraryCards";
import type { LibraryItem, LibraryType } from "@/types/library";

interface PageProps {
  searchParams: Promise<{ q?: string | string[] }>;
}

export const revalidate = 0; // Fetch dynamic data on every request

export default async function LibraryPage({ searchParams }: PageProps) {
  const { q } = await searchParams;
  const query = (Array.isArray(q) ? q[0] : q)?.trim() ?? "";
  const items = await getLibraryItems();

  if (query) {
    const needle = query.toLowerCase();
    const results = items.filter((item) =>
      [item.title, item.topic, item.author ?? "", plainTextOf(item)].some((t) => t.toLowerCase().includes(needle))
    );
    return (
      <LibraryShell items={items} active="search" query={query}>
        <div className="max-w-3xl">
          <p className="text-stone mb-4" role="status">
            {results.length} {results.length === 1 ? "piece" : "pieces"} for &ldquo;{query}&rdquo;
          </p>
          {results.length ? (
            <div className="divide-y divide-stone-edge/70">
              {results.map((item) => (
                <StoryRow key={item.id} item={item} showType />
              ))}
            </div>
          ) : (
            <LibraryEmpty message="Nothing matches that yet. Try another word." href="/library" action="Back to the library" />
          )}
        </div>
      </LibraryShell>
    );
  }

  if (!items.length) {
    return (
      <LibraryShell items={items} active="all">
        <LibraryEmpty message="Nothing here yet." href="/library/submit" action="Add the first piece" />
      </LibraryShell>
    );
  }

  // Lead with the featured piece, or the newest article; then the newest of everything else.
  const lead =
    items.find((i) => i.featured) ??
    items.find((i) => i.type === "long-messages" || i.type === "write-ups") ??
    items[0];
  const byDate = items
    .filter((i) => i.id !== lead.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const latest = byDate.slice(0, 4);
  const shown = new Set([lead.id, ...latest.map((i) => i.id)]);
  const pick = (type: LibraryType, n: number) => byDate.filter((i) => i.type === type && !shown.has(i.id)).slice(0, n);
  const total = (type: LibraryType) => items.filter((i) => i.type === type).length;

  const messages = pick("long-messages", 4);
  const writeUps = pick("write-ups", 4);
  const poems = pick("poems", 3);
  const videos = pick("videos", 3);

  return (
    <LibraryShell items={items} active="all">
      <div className="grid gap-12 lg:grid-cols-[1.7fr_1fr] lg:gap-16">
        <LeadCard item={lead} />
        {latest.length > 0 && (
          <div>
            <h2 className="text-sm font-semibold text-ink pb-3 border-b border-ink">Latest</h2>
            <div className="divide-y divide-stone-edge/70">
              {latest.map((item) => (
                <CompactRow key={item.id} item={item} />
              ))}
            </div>
          </div>
        )}
      </div>

      <Section type="long-messages" total={total("long-messages")} items={messages}>
        <Rows items={messages} />
      </Section>

      <Section type="poems" total={total("poems")} items={poems}>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {poems.map((item) => (
            <VerseCard key={item.id} item={item} />
          ))}
        </div>
      </Section>

      <Section type="write-ups" total={total("write-ups")} items={writeUps}>
        <Rows items={writeUps} />
      </Section>

      <Section type="videos" total={total("videos")} items={videos}>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {videos.map((item) => (
            <VideoCard key={item.id} item={item} />
          ))}
        </div>
      </Section>
    </LibraryShell>
  );
}

function Rows({ items }: { items: LibraryItem[] }) {
  return (
    <div className="grid gap-x-16 lg:grid-cols-2 -mt-6">
      {items.map((item) => (
        <div key={item.id} className="border-b border-stone-edge/70">
          <StoryRow item={item} />
        </div>
      ))}
    </div>
  );
}

function Section({
  type,
  total,
  items,
  children,
}: {
  type: LibraryType;
  total: number;
  items: LibraryItem[];
  children: React.ReactNode;
}) {
  if (!items.length) return null;
  const info = LIBRARY_TYPES.find((t) => t.id === type)!;
  return (
    <section className="mt-20">
      <div className="flex items-baseline justify-between gap-4 border-b border-ink pb-3 mb-6">
        <h2 className="text-3xl font-bold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>
          {info.name}
        </h2>
        {total > items.length && (
          <Link
            href={`/library/type/${type}`}
            className="shrink-0 text-sm font-semibold text-gold-deep hover:text-ink transition-colors"
          >
            See all {total}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
