import Link from "next/link";
import SiteNav from "@/components/SiteNav";
import type { LibraryItem, LibraryType } from "@/types/library";
import { LIBRARY_TYPES } from "@/lib/library-format";

/** Shared frame for the library home, each collection, and search. */
export default function LibraryShell({
  items,
  active,
  query = "",
  children,
}: {
  /** Every published piece, for the tab counts */
  items: LibraryItem[];
  active: LibraryType | "all" | "search";
  query?: string;
  children: React.ReactNode;
}) {
  const current = LIBRARY_TYPES.find((t) => t.id === active);
  const tabs = [
    { id: "all", name: "All", href: "/library", count: items.length },
    ...LIBRARY_TYPES.map((t) => ({
      id: t.id as string,
      name: t.name,
      href: `/library/type/${t.id}`,
      count: items.filter((i) => i.type === t.id).length,
    })),
  ];

  return (
    <main className="flex flex-col flex-1 min-h-screen bg-vellum text-ink">
      <SiteNav />

      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-10 sm:pt-14">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <h1
              className="text-5xl sm:text-6xl font-bold tracking-tight leading-none"
              style={{ fontFamily: "var(--font-display)" }}
            >
              {current?.name ?? "Library"}
            </h1>
            <p className="mt-3 text-base text-stone">
              {current?.desc ?? "Teachings, reflections, poems and videos from the BURP community."}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <form action="/library" method="GET" role="search" className="relative flex-1 md:w-64">
              <input
                type="search"
                name="q"
                key={query}
                defaultValue={query}
                aria-label="Search the library"
                placeholder="Search the library"
                className="w-full h-11 rounded-full border border-stone-edge bg-white pl-5 pr-11 text-base sm:text-sm text-ink placeholder:text-stone focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold"
              />
              <button
                type="submit"
                aria-label="Search"
                className="absolute right-1 top-1 flex h-9 w-9 items-center justify-center rounded-full text-stone hover:text-ink"
              >
                <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" d="M21 21l-5-5m1-6a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </button>
            </form>
            <Link
              href={current ? `/library/submit?type=${current.id}` : "/library/submit"}
              className="inline-flex h-11 shrink-0 items-center rounded-full bg-ink px-6 text-sm font-semibold text-vellum hover:bg-gold-deep transition-colors duration-140"
            >
              Write
            </Link>
          </div>
        </div>

        <nav
          aria-label="Library collections"
          className="mt-8 -mx-4 sm:mx-0 px-4 sm:px-0 flex gap-6 overflow-x-auto border-b border-stone-edge [scrollbar-width:none]"
        >
          {tabs.map((tab) => (
            <Link
              key={tab.id}
              href={tab.href}
              aria-current={tab.id === active ? "page" : undefined}
              className={`shrink-0 whitespace-nowrap border-b-2 -mb-px py-3 text-sm font-medium transition-colors duration-140 ${
                tab.id === active ? "border-ink text-ink" : "border-transparent text-stone hover:text-ink"
              }`}
            >
              {tab.name} <span className="ml-0.5 text-xs font-normal text-stone tabular-nums">{tab.count}</span>
            </Link>
          ))}
        </nav>
      </div>

      <div className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-20">{children}</div>
      <LibraryFooter />
    </main>
  );
}

export function LibraryFooter() {
  return (
    <footer className="border-t border-stone-edge bg-parchment-soft">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between text-sm text-stone">
        <p>Have something to share? Every piece here was written or chosen by a member.</p>
        <Link href="/library/submit" className="font-semibold text-gold-deep hover:text-ink transition-colors">
          Add to the library
        </Link>
      </div>
    </footer>
  );
}

export function LibraryEmpty({ message, href, action }: { message: string; href: string; action: string }) {
  return (
    <div className="py-16 text-center">
      <p className="text-stone mb-6">{message}</p>
      <Link
        href={href}
        className="inline-flex h-11 items-center rounded-full border border-stone-edge px-6 text-sm font-semibold text-ink hover:border-gold transition-colors"
      >
        {action}
      </Link>
    </div>
  );
}
