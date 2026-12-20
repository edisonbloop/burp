"use server";

import { getSupabase } from "./supabase";
import { getCurrentDayNumber } from "./day-number";
import type { Wrapped, WrappedCommunity, WrappedMe, WrappedPersona } from "@/types/wrapped";

/**
 * BURP Wrapped 2026. Everything is counted live from what people did on the
 * site this year. Community totals are public; a member's own numbers are
 * only returned to them (checked with their sign-in token). Reflections
 * ("burps") are the heart of it: each belongs to a day of the One Year Bible
 * plan, and that day's first reading gives its book.
 */

const YEAR = 2026;
const yearStart = `${YEAR}-01-01T00:00:00Z`;
const yearEnd = `${YEAR + 1}-01-01T00:00:00Z`;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

type Reflection = { user_id: string | null; plan_id: string | null; content: string | null; created_at: string };

const wordsIn = (s: string | null) => (s ?? "").trim().split(/\s+/).filter(Boolean).length;

/** "1 Corinthians 4:1-7:40" → "1 Corinthians"; "Psalm 7" → "Psalms". */
function bookOf(reading: string | undefined): string | null {
  const m = reading?.trim().match(/^(.+?)\s+\d+(?::|\s*$|-)/);
  if (!m) return null;
  return m[1] === "Psalm" ? "Psalms" : m[1];
}

function busiest(dates: string[]): string | null {
  const counts = new Map<number, number>();
  for (const d of dates) {
    const m = new Date(d).getUTCMonth();
    counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  let best: [number, number] | null = null;
  for (const e of counts) if (!best || e[1] > best[1]) best = e;
  return best ? MONTHS[best[0]] : null;
}

function top(names: (string | null)[]): { name: string; count: number } | null {
  const counts = new Map<string, number>();
  for (const n of names) if (n) counts.set(n, (counts.get(n) ?? 0) + 1);
  let best: { name: string; count: number } | null = null;
  for (const [name, count] of counts) if (!best || count > best.count) best = { name, count };
  return best;
}

function longestRun(days: number[]): number {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  for (let i = 0; i < sorted.length; i++) {
    run = i > 0 && sorted[i] === sorted[i - 1] + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}

function personaFor(me: Omit<WrappedMe, "persona">): WrappedPersona {
  const avg = me.reflections ? me.words / me.reflections : 0;
  if (me.reflections === 0)
    return { title: "The Quiet Feaster", emoji: "🕯️", line: "Not every feast is spoken aloud. 2027 might be your year to burp." };
  if (me.rank === 1) return { title: "The Chief Burper", emoji: "👑", line: "Nobody burped more than you this year. The table is richer for it." };
  if (me.longestStreak >= 7) return { title: "The Faithful Feaster", emoji: "🔥", line: "Day after day, you kept showing up to the Word." };
  if (avg >= 120) return { title: "The Deep Diver", emoji: "🌊", line: "You don't skim. When you reflect, you go all the way down." };
  if (me.comments >= 3) return { title: "The Encourager", emoji: "🤝", line: "You didn't just share — you answered others and kept the conversation alive." };
  if (me.books >= 6) return { title: "The Explorer", emoji: "🧭", line: "You burped your way across the Bible, book after book." };
  if (me.reflections >= 10) return { title: "The Steady Voice", emoji: "🎙️", line: "Reliable, honest and always there with something to say." };
  return { title: "The Honest Burper", emoji: "💬", line: "When something stirred you, you said so. That's what BURP is for." };
}

async function userFromToken(accessToken: string | null) {
  if (!accessToken) return null;
  try {
    const { data } = await getSupabase().auth.getUser(accessToken);
    return data.user ?? null;
  } catch {
    return null;
  }
}

export async function getWrapped(accessToken: string | null): Promise<Wrapped> {
  const supabase = getSupabase();
  const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;
  const head = { count: "exact" as const, head: true };
  const planDay = getCurrentDayNumber();

  const [
    { data: reflectionData },
    { data: planData },
    { data: dayData },
    { data: profileData },
    stones,
    libraryPieces,
    birthdayCards,
    birthdayMessages,
    { data: thanksgiving },
    { data: worship },
    sharehouseNeeds,
  ] = await Promise.all([
    supabase.from("discussions").select("user_id, plan_id, content, created_at").gte("created_at", yearStart).lt("created_at", yearEnd),
    supabase.from("reading_plans").select("id, day_number"),
    supabase.from("one_year_plan_days").select("day_number, readings"),
    supabase.from("profiles").select("id, full_name, created_at"),
    count(supabase.from("stones").select("id", head).eq("approved", true)),
    count(supabase.from("library_items").select("id", head).eq("approved", true)),
    count(supabase.from("birthday_cards").select("id", head)),
    count(supabase.from("birthday_card_messages").select("id", head)),
    supabase.from("thanksgiving_rsvps").select("id"),
    supabase.from("worship_attendance").select("guest_count"),
    count(supabase.from("sharehouse_needs").select("id", head).eq("approved", true)),
  ]);

  const reflections = (reflectionData ?? []) as Reflection[];
  const dayOfPlan = new Map((planData ?? []).map((p) => [p.id as string, p.day_number as number]));
  const bookOfDay = new Map(
    (dayData ?? []).map((d) => [d.day_number as number, bookOf((d.readings as string[] | null)?.[0])])
  );
  const firstReadingOfDay = new Map((dayData ?? []).map((d) => [d.day_number as number, (d.readings as string[] | null)?.[0] ?? null]));
  const dayOf = (r: Reflection) => (r.plan_id ? dayOfPlan.get(r.plan_id) ?? null : null);
  const bookOfReflection = (r: Reflection) => {
    const d = dayOf(r);
    return d ? bookOfDay.get(d) ?? null : null;
  };

  const profiles = profileData ?? [];
  const perUser = new Map<string, number>();
  for (const r of reflections) if (r.user_id) perUser.set(r.user_id, (perUser.get(r.user_id) ?? 0) + 1);

  const booksSoFar = new Set(
    [...bookOfDay.entries()].filter(([day, book]) => day <= planDay && book).map(([, book]) => book)
  ).size;

  const community: WrappedCommunity = {
    year: YEAR,
    members: profiles.length,
    newMembers: profiles.filter((p) => (p.created_at as string) >= yearStart && (p.created_at as string) < yearEnd).length,
    reflections: reflections.length,
    words: reflections.reduce((s, r) => s + wordsIn(r.content), 0),
    reflectors: perUser.size,
    anonymousReflections: reflections.filter((r) => !r.user_id).length,
    planDay,
    booksSoFar,
    busiestMonth: busiest(reflections.map((r) => r.created_at)),
    topBook: top(reflections.map(bookOfReflection)),
    stones,
    libraryPieces,
    birthdayCards,
    birthdayMessages,
    gatheringGuests:
      (thanksgiving ?? []).length + (worship ?? []).reduce((s, w) => s + 1 + ((w.guest_count as number | null) ?? 0), 0),
    sharehouseNeeds,
  };

  const user = await userFromToken(accessToken);
  if (!user) return { community, me: null, signedIn: false };

  const mine = reflections.filter((r) => r.user_id === user.id).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const profile = profiles.find((p) => p.id === user.id);
  const fullName = ((profile?.full_name as string | null) || (user.user_metadata?.full_name as string | undefined) || "").trim();
  const myCount = mine.length;
  const days = mine.map(dayOf).filter((d): d is number => d !== null);

  const [comments, library, awardsVoted, santa] = await Promise.all([
    count(supabase.from("comments").select("id", head).eq("user_id", user.id).gte("created_at", yearStart)),
    count(supabase.from("library_items").select("id", head).eq("user_id", user.id).eq("approved", true)),
    supabase
      .from("award_votes")
      .select("id", head)
      .eq("voter_id", user.id)
      .then((r) => r.count ?? 0, () => 0),
    supabase
      .from("secret_santa_entries")
      .select("id", head)
      .eq("user_id", user.id)
      .then((r) => r.count ?? 0, () => 0),
  ]);

  const joined = (profile?.created_at as string | undefined) ?? user.created_at;
  const first = mine[0];
  const firstDay = first ? dayOf(first) : null;

  const base: Omit<WrappedMe, "persona"> = {
    firstName: fullName.split(/\s+/)[0] || "friend",
    joinedMonth: joined && joined >= yearStart ? MONTHS[new Date(joined).getUTCMonth()] : null,
    reflections: myCount,
    words: mine.reduce((s, r) => s + wordsIn(r.content), 0),
    daysReflected: new Set(days).size,
    longestStreak: longestRun(days),
    longestReflectionWords: mine.reduce((m, r) => Math.max(m, wordsIn(r.content)), 0),
    books: new Set(mine.map(bookOfReflection).filter(Boolean)).size,
    topBook: top(mine.map(bookOfReflection)),
    firstReflection: first
      ? { date: first.created_at, passage: firstDay ? firstReadingOfDay.get(firstDay) ?? null : null }
      : null,
    busiestMonth: busiest(mine.map((r) => r.created_at)),
    rank: myCount ? [...perUser.values()].filter((n) => n > myCount).length + 1 : null,
    reflectors: perUser.size,
    comments,
    libraryPieces: library,
    awardsVoted,
    joinedSecretSanta: santa > 0,
  };

  return { community, me: { ...base, persona: personaFor(base) }, signedIn: true };
}
