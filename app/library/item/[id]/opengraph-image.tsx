import { ImageResponse } from "next/og";
import { getLibraryItemById } from "@/lib/library-actions";
import { coverOf, excerptOf, typeInfo } from "@/lib/library-format";

export const runtime = "nodejs";
export const alt = "BURP Library";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The cover as a data URL, or null if it can't be fetched or drawn (WebP isn't supported here). */
async function loadCover(url: string | null) {
  if (!url) return null;
  try {
    const res = await fetch(url);
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !/^image\/(jpeg|png)/.test(type)) return null;
    return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
  } catch {
    return null;
  }
}

export default async function OGImage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = await getLibraryItemById(id);

  const rawTitle = item?.title ?? "BURP Library";
  const title = rawTitle.length > 110 ? rawTitle.slice(0, 107).trimEnd() + "…" : rawTitle;
  const label = item ? `${typeInfo(item.type).singular} on ${item.topic}` : "Berean Upper Room Platform";
  const cover = item ? await loadCover(coverOf(item)) : null;
  const excerpt = item ? excerptOf(item, title.length > 60 ? 110 : 170) : "";
  const width = cover ? 660 : 1200;
  const base = cover ? 54 : 76;
  const fontSize = title.length > 80 ? base * 0.68 : title.length > 45 ? base * 0.82 : base;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#FBF8F1" }}>
        <div
          style={{
            width,
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: cover ? "56px 48px" : "64px 80px",
          }}
        >
          <div style={{ display: "flex", fontSize: 26, color: "#8E6F33" }}>{label}</div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize, fontWeight: 700, color: "#1A1714", lineHeight: 1.12, letterSpacing: "-0.02em" }}>
              {title}
            </div>
            {excerpt && !cover && (
              <div style={{ display: "flex", marginTop: 28, fontSize: 28, color: "#6B5F50", lineHeight: 1.45 }}>
                {excerpt}
              </div>
            )}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 26, color: "#1A1714" }}>
            <div style={{ display: "flex" }}>{item?.author || "Anonymous"}</div>
            <div style={{ display: "flex", color: "#6B5F50" }}>burp.ink</div>
          </div>
        </div>
        {cover && (
          // eslint-disable-next-line jsx-a11y/alt-text
          <img src={cover} width={540} height={630} style={{ objectFit: "cover" }} />
        )}
      </div>
    ),
    size
  );
}
