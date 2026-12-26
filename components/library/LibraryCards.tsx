import Link from "next/link";
import Image from "next/image";
import type { LibraryItem } from "@/types/library";
import {
  coverOf,
  excerptOf,
  formatDate,
  plainTextOf,
  readingMinutes,
  typeInfo,
  videoDescription,
  youTubeId,
} from "@/lib/library-format";

const display = { fontFamily: "var(--font-display)" };
const titleHover = "group-hover:text-gold-deep transition-colors duration-140";
const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold";

function Byline({ item, minutes = false }: { item: LibraryItem; minutes?: boolean }) {
  return (
    <p className="text-[13px] text-stone">
      <span className="font-medium text-ink">{item.author || "Anonymous"}</span>
      {" · "}
      {formatDate(item.created_at)}
      {minutes && ` · ${readingMinutes(item)} min read`}
    </p>
  );
}

/** The big opening piece on the library home. */
export function LeadCard({ item }: { item: LibraryItem }) {
  const cover = coverOf(item);
  return (
    <Link href={`/library/item/${item.id}`} className={`group block ${focusRing}`}>
      {cover && (
        <div className="relative aspect-[16/9] mb-6 overflow-hidden rounded-2xl bg-parchment-deep">
          <Image src={cover} alt="" fill priority sizes="(min-width: 1024px) 680px, 100vw" className="object-cover" />
        </div>
      )}
      <p className="text-[13px] font-medium text-gold-deep mb-2">
        {typeInfo(item.type).singular} on {item.topic}
      </p>
      <h2
        className={`font-bold text-ink tracking-tight leading-[1.05] text-balance break-words ${titleHover} ${
          cover ? "text-4xl" : "text-4xl sm:text-6xl"
        }`}
        style={display}
      >
        {item.title}
      </h2>
      <p className={`mt-4 mb-5 text-stone leading-relaxed max-w-[60ch] ${cover ? "text-base" : "text-lg"}`}>
        {excerptOf(item, cover ? 180 : 280)}
      </p>
      <Byline item={item} minutes />
    </Link>
  );
}

/** Title-and-byline line for "Latest" lists. */
export function CompactRow({ item }: { item: LibraryItem }) {
  return (
    <Link href={`/library/item/${item.id}`} className={`group block py-4 ${focusRing}`}>
      <p className="text-[13px] text-gold-deep mb-0.5">{typeInfo(item.type).singular}</p>
      <h3 className={`text-xl font-bold text-ink leading-snug line-clamp-2 break-words ${titleHover}`} style={display}>
        {item.title}
      </h3>
      <div className="mt-1">
        <Byline item={item} />
      </div>
    </Link>
  );
}

/** Reading-list row: works with or without an image. */
export function StoryRow({ item, showType = false }: { item: LibraryItem; showType?: boolean }) {
  const videoId = item.type === "videos" ? youTubeId(item.content) : null;
  const thumb = videoId ? `https://img.youtube.com/vi/${videoId}/mqdefault.jpg` : coverOf(item);
  const excerpt = excerptOf(item, 170);
  return (
    <Link href={`/library/item/${item.id}`} className={`group flex items-start gap-5 sm:gap-8 py-6 ${focusRing}`}>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] text-gold-deep mb-1">
          {showType ? `${typeInfo(item.type).singular} · ${item.topic}` : item.topic}
        </p>
        <h3
          className={`text-2xl font-bold text-ink leading-tight text-balance line-clamp-3 break-words ${titleHover}`}
          style={display}
        >
          {item.title}
        </h3>
        {excerpt && <p className="mt-2 text-[15px] text-stone leading-relaxed line-clamp-2">{excerpt}</p>}
        <div className="mt-3">
          <Byline item={item} minutes={item.type !== "videos" && item.type !== "poems"} />
        </div>
      </div>
      {thumb && (
        <div className="relative w-24 sm:w-44 aspect-[4/3] shrink-0 overflow-hidden rounded-xl bg-parchment-deep">
          <Image src={thumb} alt="" fill sizes="176px" className="object-cover" />
        </div>
      )}
    </Link>
  );
}

/** Poems and short pieces show their opening lines, set as verse. */
export function VerseCard({ item }: { item: LibraryItem }) {
  const lines = plainTextOf(item)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const cover = coverOf(item);
  return (
    <Link
      href={`/library/item/${item.id}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-stone-edge bg-vellum hover:border-gold transition-colors duration-140 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
    >
      {cover && (
        <div className="relative aspect-[16/9] bg-parchment-deep">
          <Image src={cover} alt="" fill sizes="(min-width: 640px) 380px, 100vw" className="object-cover" />
        </div>
      )}
      <div className="flex flex-1 flex-col p-6">
        <h3 className={`text-2xl font-bold text-ink leading-tight line-clamp-2 break-words ${titleHover}`} style={display}>
          {item.title}
        </h3>
        <div className="mt-3 mb-6 text-lg leading-[1.55] text-stone" style={display}>
          {lines.slice(0, 4).map((line, i) => (
            <p key={i} className="line-clamp-2">
              {line}
            </p>
          ))}
        </div>
        <div className="mt-auto">
          <Byline item={item} />
        </div>
      </div>
    </Link>
  );
}

export function VideoCard({ item }: { item: LibraryItem }) {
  const videoId = youTubeId(item.content);
  const description = videoDescription(item.content);
  return (
    <Link href={`/library/item/${item.id}`} className={`group block ${focusRing}`}>
      <div className="relative aspect-video overflow-hidden rounded-2xl bg-parchment-deep">
        {videoId && (
          <Image
            src={`https://img.youtube.com/vi/${videoId}/mqdefault.jpg`}
            alt=""
            fill
            sizes="(min-width: 640px) 380px, 100vw"
            className="object-cover"
          />
        )}
        <span className="absolute inset-0 m-auto flex h-12 w-12 items-center justify-center rounded-full bg-ink/75 text-vellum group-hover:bg-gold-deep transition-colors">
          <svg className="ml-0.5 h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M8 5v14l11-7z" />
          </svg>
        </span>
      </div>
      <h3 className={`mt-4 text-xl font-bold text-ink leading-snug line-clamp-2 break-words ${titleHover}`} style={display}>
        {item.title}
      </h3>
      {description && <p className="mt-1 text-[15px] text-stone line-clamp-2">{description}</p>}
      <div className="mt-2">
        <Byline item={item} />
      </div>
    </Link>
  );
}

/** The right layout for a set of pieces of one type. */
export function PieceList({ items }: { items: LibraryItem[] }) {
  const type = items[0]?.type;
  if (type === "poems" || type === "others" || type === "videos") {
    const Card = type === "videos" ? VideoCard : VerseCard;
    return (
      <div className="grid gap-6 sm:grid-cols-2">
        {items.map((item) => (
          <Card key={item.id} item={item} />
        ))}
      </div>
    );
  }
  return (
    <div className="divide-y divide-stone-edge/70 -mt-6">
      {items.map((item) => (
        <StoryRow key={item.id} item={item} />
      ))}
    </div>
  );
}
