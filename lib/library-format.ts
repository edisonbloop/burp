import type { LibraryItem, LibraryType } from "@/types/library";

/**
 * Pure helpers for showing library pieces. Safe on the server and in the browser.
 *
 * Content is stored as Tiptap HTML (newer prose), plain text (poems, older
 * pieces) or "url\n\ndescription" (videos). Anything shown as a summary must go
 * through excerptOf(), never the raw content.
 */

export const LIBRARY_TYPES: { id: LibraryType; name: string; singular: string; desc: string }[] = [
  { id: "long-messages", name: "Long messages", singular: "Long message", desc: "Full teachings, essays and sermons." },
  { id: "write-ups", name: "Write-ups", singular: "Write-up", desc: "Shorter reflections, devotionals and testimonies." },
  { id: "poems", name: "Poems", singular: "Poem", desc: "Verse, lyrics and written prayers." },
  { id: "videos", name: "Videos", singular: "Video", desc: "Sermons and teachings worth watching." },
  { id: "others", name: "Others", singular: "Other", desc: "Quotes, short prayers and notes." },
];

export function typeInfo(type: LibraryType) {
  return LIBRARY_TYPES.find((t) => t.id === type) ?? LIBRARY_TYPES[LIBRARY_TYPES.length - 1];
}

type Piece = Pick<LibraryItem, "type" | "content">;

export const isRichHtml = (content: string) => content.trimStart().startsWith("<");

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? whole;
    const point = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
  });
}

/** HTML → plain text, keeping paragraph and line breaks. */
export function htmlToPlain(html: string) {
  const text = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|h[1-6]|blockquote|ul|ol)>/gi, "\n\n")
    .replace(/<\/li>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return decodeEntities(text).replace(/\n{3,}/g, "\n\n").trim();
}

/** Plain text → HTML, so older pieces keep their breaks in the rich editor. */
export function plainToHtml(text: string) {
  if (!text.trim() || isRichHtml(text)) return text;
  const escaped = text.trim().replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return escaped
    .split(/\n\s*\n/)
    .map((p) => `<p>${p.trim().replace(/\n/g, "<br>")}</p>`)
    .join("");
}

export function videoDescription(content: string) {
  return content.split("\n").slice(1).join("\n").trim();
}

/** The readable text of a piece, with no markup and no video URL. */
export function plainTextOf(item: Piece) {
  if (item.type === "videos") return videoDescription(item.content);
  return isRichHtml(item.content) ? htmlToPlain(item.content) : item.content.trim();
}

/** One-line summary for cards, search results and link previews. */
export function excerptOf(item: Piece, max = 160) {
  // Skip headings like "Introduction" when there's body text to show instead
  const body = isRichHtml(item.content)
    ? plainTextOf({ ...item, content: item.content.replace(/<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>/gi, "") })
    : "";
  const text = (body || plainTextOf(item)).replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20)).replace(/[\s,;:.–—-]+$/, "") + "…";
}

export function readingMinutes(item: Piece) {
  return Math.max(1, Math.round(plainTextOf(item).split(/\s+/).length / 220));
}

export function youTubeId(content: string): string | null {
  const url = content.split("\n")[0].trim();
  const m = url.match(/(?:[?&]v=|youtu\.be\/|\/embed\/|\/shorts\/|\/live\/)([\w-]{6,20})/);
  return m ? m[1] : null;
}

/** Chosen cover, else the first image in the piece, else none. */
export function coverOf(item: Pick<LibraryItem, "type" | "content" | "cover_url">): string | null {
  if (item.cover_url) return item.cover_url;
  if (item.type === "videos" || !isRichHtml(item.content)) return null;
  const src = item.content.match(/<img[^>]*\ssrc="([^"]+)"/i)?.[1];
  return src && isLibraryImage(src) ? src : null;
}

/** True only for files in our own library storage bucket. */
export function isLibraryImage(url: string) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return !!base && url.startsWith(`${base}/storage/v1/object/public/library/`);
}

export function formatDate(iso: string, month: "short" | "long" = "short") {
  return new Date(iso).toLocaleDateString("en-US", { month, day: "numeric", year: "numeric", timeZone: "UTC" });
}
