import Link from "next/link";
import Image from "next/image";
import { cache } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getLibraryItemById, getLibraryItems } from "@/lib/library-actions";
import {
  excerptOf,
  formatDate,
  isRichHtml,
  plainToHtml,
  readingMinutes,
  typeInfo,
  videoDescription,
  youTubeId,
} from "@/lib/library-format";
import { sanitizeLibraryHtml } from "@/lib/library-sanitize";
import SiteNav from "@/components/SiteNav";
import ShareButton from "@/components/ShareButton";
import ViewTracker from "@/components/ViewTracker";
import EditItemButton from "@/components/EditItemButton";
import { CompactRow } from "@/components/library/LibraryCards";
import { LibraryFooter } from "@/components/library/LibraryShell";
import type { LibraryItem } from "@/types/library";

interface PageProps {
  params: Promise<{ id: string }>;
}

const BASE_URL = "https://www.burp.ink";
const display = { fontFamily: "var(--font-display)" };

export const revalidate = 0; // Fresh database fetches for specific items

const getItem = cache(getLibraryItemById);

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const item = await getItem(id);
  if (!item) return { title: "Not found — BURP" };

  const description =
    excerptOf(item) || `A ${typeInfo(item.type).singular.toLowerCase()} on ${item.topic} from the BURP library.`;
  const url = `${BASE_URL}/library/item/${id}`;

  return {
    title: `${item.title} — BURP Library`,
    description,
    openGraph: {
      title: item.title,
      description,
      url,
      siteName: "BURP — Berean Upper Room Platform",
      type: "article",
      publishedTime: item.created_at,
      authors: item.author ? [item.author] : undefined,
      locale: "en_US",
    },
    twitter: { card: "summary_large_image", title: item.title, description, site: "@burpink" },
    alternates: { canonical: url },
  };
}

export default async function LibraryItemPage({ params }: PageProps) {
  const { id } = await params;
  const item = await getItem(id);
  if (!item) notFound();

  const info = typeInfo(item.type);
  const isVideo = item.type === "videos";
  const isPoem = item.type === "poems";

  // Same topic first, then more of the same kind
  const others = (await getLibraryItems()).filter((i) => i.id !== id);
  const related = [
    ...others.filter((i) => i.topic === item.topic && i.type === item.type),
    ...others.filter((i) => i.topic === item.topic && i.type !== item.type),
    ...others.filter((i) => i.topic !== item.topic && i.type === item.type),
  ].slice(0, 3);

  return (
    <main className="flex flex-col flex-1 min-h-screen bg-vellum text-ink">
      <ViewTracker itemId={id} />
      <SiteNav />

      <article className="w-full flex-1 px-4 sm:px-6 pt-8 sm:pt-12 pb-20">
        <header className="max-w-[44rem] mx-auto">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-sm text-stone">
            <Link href="/library" className="hover:text-ink transition-colors">
              Library
            </Link>
            <span aria-hidden="true">/</span>
            <Link href={`/library/type/${item.type}`} className="hover:text-ink transition-colors">
              {info.name}
            </Link>
          </nav>

          <h1
            className="mt-6 text-4xl sm:text-6xl font-bold tracking-tight leading-[1.05] text-balance break-words"
            style={display}
          >
            {item.title}
          </h1>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-b border-stone-edge pb-6">
            <div className="text-sm text-stone">
              <p className="text-base font-medium text-ink">{item.author || "Anonymous"}</p>
              <p className="mt-0.5">
                {formatDate(item.created_at, "long")}
                {!isVideo && !isPoem && ` · ${readingMinutes(item)} min read`}
                {" · "}
                <Link
                  href={`/library/type/${item.type}?topic=${encodeURIComponent(item.topic)}`}
                  className="text-gold-deep hover:text-ink transition-colors"
                >
                  {item.topic}
                </Link>
              </p>
            </div>
            <div className="flex items-center gap-5">
              <EditItemButton itemId={id} itemUserId={item.user_id} />
              <ShareButton title={item.title} />
            </div>
          </div>
        </header>

        {item.cover_url && !isVideo && (
          <div className="relative max-w-4xl mx-auto mt-8 aspect-[16/9] overflow-hidden rounded-2xl bg-parchment-deep">
            <Image
              src={item.cover_url}
              alt=""
              fill
              priority
              sizes="(min-width: 960px) 896px, 100vw"
              className="object-cover"
            />
          </div>
        )}

        <div className="max-w-[44rem] mx-auto mt-10">
          <Body item={item} />

          {item.source_url && /^https?:\/\//i.test(item.source_url) && (
            <p className="mt-10 text-sm text-stone">
              First published{" "}
              <a
                href={item.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-gold-deep underline underline-offset-4 hover:text-ink"
              >
                on another site
              </a>
              .
            </p>
          )}
        </div>
      </article>

      {related.length > 0 && (
        <section className="w-full bg-parchment-soft border-t border-stone-edge">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14">
            <h2 className="text-3xl font-bold tracking-tight mb-4" style={display}>
              Keep reading
            </h2>
            <div className="grid sm:grid-cols-3 sm:gap-10 divide-y sm:divide-y-0 divide-stone-edge">
              {related.map((r) => (
                <CompactRow key={r.id} item={r} />
              ))}
            </div>
          </div>
        </section>
      )}
      <LibraryFooter />
    </main>
  );
}

function Body({ item }: { item: LibraryItem }) {
  if (item.type === "videos") {
    const videoId = youTubeId(item.content);
    const description = videoDescription(item.content);
    return (
      <>
        {videoId ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${videoId}`}
            title={item.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="w-full aspect-video rounded-2xl bg-ink"
          />
        ) : (
          <p className="rounded-2xl bg-parchment-soft p-8 text-center text-stone">
            This video couldn&rsquo;t be loaded. The link may be wrong.
          </p>
        )}
        {description && <p className="mt-6 whitespace-pre-line text-lg leading-relaxed text-stone">{description}</p>}
      </>
    );
  }

  if (item.type === "poems" && !isRichHtml(item.content)) {
    return (
      <p className="whitespace-pre-wrap text-[1.4rem] sm:text-2xl leading-[1.6] text-ink" style={display}>
        {item.content}
      </p>
    );
  }

  return (
    <div
      className="burp-prose library-prose text-ink"
      dangerouslySetInnerHTML={{ __html: sanitizeLibraryHtml(plainToHtml(item.content)) }}
    />
  );
}
