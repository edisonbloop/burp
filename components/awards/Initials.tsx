const TONES = [
  ["#14233A", "#E8C9A0"],
  ["#8E6F33", "#FBF8F1"],
  ["#4A6B7A", "#FBF8F1"],
  ["#5B7A4A", "#FBF8F1"],
  ["#6B5F50", "#F5E9D2"],
  ["#9C3A2A", "#FBF8F1"],
];

/** A round initials badge, coloured consistently by name. */
export default function Initials({ name, size = "md" }: { name: string; size?: "sm" | "md" | "xl" }) {
  const parts = name.trim().split(/\s+/);
  const letters = ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [bg, fg] = TONES[h % TONES.length];
  const dim = size === "sm" ? "h-6 w-6 text-[10px]" : size === "xl" ? "h-24 w-24 text-3xl" : "h-9 w-9 text-xs";
  return (
    <span
      aria-hidden
      className={`${dim} shrink-0 rounded-full flex items-center justify-center font-bold tracking-wide`}
      style={{ background: bg, color: fg, fontFamily: "var(--font-accent)" }}
    >
      {letters}
    </span>
  );
}
