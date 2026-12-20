"use server";

import { revalidatePath } from "next/cache";
import { requireAdminSession } from "./admin-session";
import { getSupabase } from "./supabase";
import {
  SANTA_HINT_MAX,
  SANTA_NAME_MAX,
  type AdminSecretSanta,
  type SecretSantaRound,
  type SecretSantaView,
} from "@/types/secretsanta";

/**
 * Secret Santa by sign-in. Members join the year's round under the name their
 * Secret Santa will see (their account name unless they change it), with an
 * optional gift hint. An admin draws once joining is done: everyone is put in
 * one random loop, so nobody gifts themselves and nobody is left out. Each
 * person then sees only who they're gifting, on any device they sign in on.
 * Late joiners are fitted into the loop by an admin.
 */

const ENTRIES = "secret_santa_entries";
const PAIRS = "secret_santa_pairs";
const clean = (s: string | null | undefined, max: number) => (s ?? "").trim().replace(/\s+/g, " ").slice(0, max);

type EntryRow = { id: string; user_id: string; name: string; hint: string | null; created_at: string };
type PairRow = { id: string; giver_entry_id: string; recipient_entry_id: string; seen_at: string | null };

function refresh() {
  revalidatePath("/admin");
  revalidatePath("/secret-santa");
}

async function signedInUser(accessToken: string | null | undefined) {
  if (!accessToken) return null;
  try {
    const { data } = await getSupabase().auth.getUser(accessToken);
    return data.user ?? null;
  } catch {
    return null;
  }
}

async function accountName(userId: string, fallback: string | undefined): Promise<string> {
  const { data } = await getSupabase().from("profiles").select("full_name").eq("id", userId).maybeSingle();
  return clean(data?.full_name || fallback || "", SANTA_NAME_MAX);
}

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** The round everyone uses: the one with the latest year. */
export async function getLatestRound(): Promise<SecretSantaRound | null> {
  try {
    const { data, error } = await getSupabase()
      .from("secret_santa_rounds")
      .select("*")
      .order("year", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return (data as SecretSantaRound | null) ?? null;
  } catch (e) {
    console.error("Error fetching secret santa round:", e);
    return null;
  }
}

// ── Members ──────────────────────────────────────────────────────────────

export async function getSecretSantaView(accessToken: string | null): Promise<SecretSantaView> {
  const round = await getLatestRound();
  if (!round) return { state: "no_round" };
  const supabase = getSupabase();

  const [{ data: entryData }, { count: pairCount }] = await Promise.all([
    supabase.from(ENTRIES).select("id, user_id, name, hint, created_at").eq("round_id", round.id),
    supabase.from(PAIRS).select("id", { count: "exact", head: true }).eq("round_id", round.id),
  ]);
  const entries = (entryData ?? []) as EntryRow[];
  const base = { roundYear: round.year, joiningOpen: round.is_active, entrants: entries.length };

  const user = await signedInUser(accessToken);
  if (!user) return { state: "signed_out", ...base };

  const mine = entries.find((e) => e.user_id === user.id) ?? null;
  let match: { name: string; hint: string | null } | null = null;
  if (mine) {
    const { data: pair } = await supabase
      .from(PAIRS)
      .select("id, recipient_entry_id, seen_at")
      .eq("round_id", round.id)
      .eq("giver_entry_id", mine.id)
      .maybeSingle();
    const recipient = pair && entries.find((e) => e.id === pair.recipient_entry_id);
    if (pair && recipient) {
      match = { name: recipient.name, hint: recipient.hint };
      if (!pair.seen_at) await supabase.from(PAIRS).update({ seen_at: new Date().toISOString() }).eq("id", pair.id);
    }
  }

  return {
    state: "signed_in",
    ...base,
    drawn: (pairCount ?? 0) > 0,
    accountName: await accountName(user.id, user.user_metadata?.full_name),
    me: mine ? { name: mine.name, hint: mine.hint } : null,
    match,
  };
}

/** Join the round, or update your name and hint. */
export async function joinSecretSanta(
  accessToken: string | null,
  input: { name: string; hint?: string | null }
): Promise<{ error?: string }> {
  try {
    const user = await signedInUser(accessToken);
    if (!user) return { error: "Please sign in again." };
    const round = await getLatestRound();
    if (!round) return { error: "Secret Santa hasn't started yet." };

    const name = clean(input.name, SANTA_NAME_MAX);
    if (name.replace(/[^\p{L}\p{N}]/gu, "").length < 2) return { error: "Please enter the name people know you by." };
    const hint = clean(input.hint, SANTA_HINT_MAX) || null;

    const supabase = getSupabase();
    const { data: existing } = await supabase
      .from(ENTRIES)
      .select("id")
      .eq("round_id", round.id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (existing) {
      const { error } = await supabase.from(ENTRIES).update({ name, hint }).eq("id", existing.id);
      if (error) return { error: error.message };
    } else {
      if (!round.is_active) return { error: "Joining has closed — names have been drawn. Ask an admin to fit you in." };
      const { error } = await supabase.from(ENTRIES).insert({ round_id: round.id, user_id: user.id, name, hint });
      if (error) return { error: error.message };
    }
    refresh();
    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't join. Please try again." };
  }
}

/** Leave the round. Only before you've been given someone to gift. */
export async function leaveSecretSanta(accessToken: string | null): Promise<{ error?: string }> {
  try {
    const user = await signedInUser(accessToken);
    if (!user) return { error: "Please sign in again." };
    const round = await getLatestRound();
    if (!round) return {};
    const supabase = getSupabase();
    const { data: mine } = await supabase
      .from(ENTRIES)
      .select("id")
      .eq("round_id", round.id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!mine) return {};
    const { count } = await supabase
      .from(PAIRS)
      .select("id", { count: "exact", head: true })
      .or(`giver_entry_id.eq.${mine.id},recipient_entry_id.eq.${mine.id}`);
    if ((count ?? 0) > 0) return { error: "Names have been drawn, so please ask an admin to take you out." };
    const { error } = await supabase.from(ENTRIES).delete().eq("id", mine.id);
    if (error) return { error: error.message };
    refresh();
    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't leave. Please try again." };
  }
}

// ── Admin ────────────────────────────────────────────────────────────────

/** Create the round for a year if it doesn't exist, and open joining. */
export async function adminStartRound(year: number): Promise<{ error?: string }> {
  try {
    await requireAdminSession();
    const supabase = getSupabase();
    const { data: existing } = await supabase.from("secret_santa_rounds").select("id").eq("year", year).maybeSingle();
    const { error } = existing
      ? await supabase.from("secret_santa_rounds").update({ is_active: true }).eq("id", existing.id)
      : await supabase.from("secret_santa_rounds").insert({ year, is_active: true });
    if (error) return { error: error.message };
    refresh();
    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to start round" };
  }
}

/** Open or close joining. */
export async function adminSetRoundActive(roundId: string, isActive: boolean): Promise<{ error?: string }> {
  try {
    await requireAdminSession();
    const { error } = await getSupabase().from("secret_santa_rounds").update({ is_active: isActive }).eq("id", roundId);
    if (error) return { error: error.message };
    refresh();
    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to update round" };
  }
}

export async function adminGetSecretSanta(): Promise<AdminSecretSanta> {
  const round = await getLatestRound();
  if (!round) return { round: null, entries: [], pairs: [] };
  try {
    await requireAdminSession();
    const supabase = getSupabase();
    const [{ data: entryData }, { data: pairData }] = await Promise.all([
      supabase.from(ENTRIES).select("id, user_id, name, hint, created_at").eq("round_id", round.id).order("created_at"),
      supabase.from(PAIRS).select("id, giver_entry_id, recipient_entry_id, seen_at").eq("round_id", round.id),
    ]);
    const entries = (entryData ?? []) as EntryRow[];
    const pairs = (pairData ?? []) as PairRow[];
    const { data: profiles } = entries.length
      ? await supabase.from("profiles").select("id, full_name").in("id", entries.map((e) => e.user_id))
      : { data: [] };
    const account = new Map((profiles ?? []).map((p) => [p.id as string, (p.full_name as string | null) ?? null]));
    const nameOf = new Map(entries.map((e) => [e.id, e.name]));
    const givers = new Set(pairs.map((p) => p.giver_entry_id));

    return {
      round,
      entries: entries.map((e) => {
        const acc = clean(account.get(e.user_id), SANTA_NAME_MAX);
        return {
          id: e.id,
          name: e.name,
          hint: e.hint,
          accountName: acc && acc.toLowerCase() !== e.name.toLowerCase() ? acc : null,
          joinedAt: e.created_at,
          paired: givers.has(e.id),
        };
      }),
      pairs: pairs
        .map((p) => ({
          giverId: p.giver_entry_id,
          giverName: nameOf.get(p.giver_entry_id) ?? "?",
          recipientName: nameOf.get(p.recipient_entry_id) ?? "?",
          seen: !!p.seen_at,
        }))
        .sort((a, b) => a.giverName.localeCompare(b.giverName)),
    };
  } catch {
    return { round, entries: [], pairs: [] };
  }
}

/**
 * Draw names: close joining and put everyone who joined into one random loop
 * (A → B → C → … → A). Refused once names are drawn; use "fit in" for late
 * joiners, or undo the draw first.
 */
export async function adminDrawNames(roundId: string): Promise<{ error?: string; drawn?: number }> {
  try {
    await requireAdminSession();
    const supabase = getSupabase();
    const { count } = await supabase.from(PAIRS).select("id", { count: "exact", head: true }).eq("round_id", roundId);
    if ((count ?? 0) > 0) return { error: "Names have already been drawn." };

    const { data } = await supabase.from(ENTRIES).select("id").eq("round_id", roundId);
    const ids = shuffle((data ?? []).map((e) => e.id as string));
    if (ids.length < 3) return { error: "At least 3 people need to join before you can draw." };

    const rows = ids.map((id, i) => ({ round_id: roundId, giver_entry_id: id, recipient_entry_id: ids[(i + 1) % ids.length] }));
    const { error } = await supabase.from(PAIRS).insert(rows);
    if (error) return { error: error.message };
    await supabase.from("secret_santa_rounds").update({ is_active: false }).eq("id", roundId);
    refresh();
    return { drawn: ids.length };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't draw names." };
  }
}

/** Remove every pairing (e.g. to redraw). Refused once anyone has seen theirs. */
export async function adminUndoDraw(roundId: string): Promise<{ error?: string }> {
  try {
    await requireAdminSession();
    const supabase = getSupabase();
    const { count } = await supabase
      .from(PAIRS)
      .select("id", { count: "exact", head: true })
      .eq("round_id", roundId)
      .not("seen_at", "is", null);
    if ((count ?? 0) > 0) return { error: `${count} ${count === 1 ? "person has" : "people have"} already seen their match, so the draw can't be undone.` };
    const { error } = await supabase.from(PAIRS).delete().eq("round_id", roundId);
    if (error) return { error: error.message };
    refresh();
    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't undo the draw." };
  }
}

/**
 * Fit people who joined after the draw into the loop. Each one is slotted in
 * after a giver who hasn't looked yet (A → B becomes A → new → B), so nobody
 * who has already seen their match is changed. If everyone has looked, the
 * giver whose match changed is named so an admin can tell them.
 */
export async function adminFitInLateJoiners(roundId: string): Promise<{ error?: string; message?: string }> {
  try {
    await requireAdminSession();
    const supabase = getSupabase();
    const [{ data: entryData }, { data: pairData }] = await Promise.all([
      supabase.from(ENTRIES).select("id, name").eq("round_id", roundId),
      supabase.from(PAIRS).select("id, giver_entry_id, recipient_entry_id, seen_at").eq("round_id", roundId),
    ]);
    const pairs = (pairData ?? []) as PairRow[];
    if (pairs.length === 0) return { error: "Draw names first." };
    const nameOf = new Map((entryData ?? []).map((e) => [e.id as string, e.name as string]));
    const paired = new Set(pairs.map((p) => p.giver_entry_id));
    const late = [...nameOf.keys()].filter((id) => !paired.has(id));
    if (late.length === 0) return { message: "Everyone is already in the draw." };

    const changedSeen: string[] = [];
    for (const id of late) {
      const unseen = pairs.filter((p) => !p.seen_at);
      const pool = unseen.length ? unseen : pairs;
      const target = pool[Math.floor(Math.random() * pool.length)];
      if (target.seen_at) changedSeen.push(nameOf.get(target.giver_entry_id) ?? "someone");

      // A → B  becomes  A → new → B. Free B first: recipients are unique.
      const b = target.recipient_entry_id;
      const { error: e1 } = await supabase.from(PAIRS).update({ recipient_entry_id: id, seen_at: null }).eq("id", target.id);
      if (e1) return { error: e1.message };
      const { data: inserted, error: e2 } = await supabase
        .from(PAIRS)
        .insert({ round_id: roundId, giver_entry_id: id, recipient_entry_id: b })
        .select("id, giver_entry_id, recipient_entry_id, seen_at")
        .single();
      if (e2) return { error: e2.message };
      target.recipient_entry_id = id;
      target.seen_at = null;
      pairs.push(inserted as PairRow);
    }

    refresh();
    const added = `Added ${late.length} ${late.length === 1 ? "person" : "people"} to the draw.`;
    return {
      message: changedSeen.length
        ? `${added} Everyone had already looked, so ${changedSeen.join(", ")} now ${changedSeen.length === 1 ? "has" : "have"} a new match — let them know to check again.`
        : added,
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't fit them in." };
  }
}

/**
 * Take someone out. If names are drawn, the loop is closed around them
 * (A → them → B becomes A → B), so only A's match changes.
 */
export async function adminRemoveEntry(entryId: string): Promise<{ error?: string; message?: string }> {
  try {
    await requireAdminSession();
    const supabase = getSupabase();
    const { data: entry } = await supabase.from(ENTRIES).select("id, round_id").eq("id", entryId).maybeSingle();
    if (!entry) return {};

    const [{ data: theirs }, { data: toThem }] = await Promise.all([
      supabase.from(PAIRS).select("id, recipient_entry_id").eq("giver_entry_id", entryId).maybeSingle(),
      supabase.from(PAIRS).select("id, giver_entry_id, seen_at").eq("recipient_entry_id", entryId).maybeSingle(),
    ]);

    let message: string | undefined;
    // Deleting the entry cascades its two pairings away; reconnect A → B after.
    const { error } = await supabase.from(ENTRIES).delete().eq("id", entryId);
    if (error) return { error: error.message };

    if (theirs && toThem && toThem.giver_entry_id !== theirs.recipient_entry_id) {
      const { error: e2 } = await supabase.from(PAIRS).insert({
        round_id: entry.round_id,
        giver_entry_id: toThem.giver_entry_id,
        recipient_entry_id: theirs.recipient_entry_id,
      });
      if (e2) return { error: e2.message };
      if (toThem.seen_at) {
        const { data: a } = await supabase.from(ENTRIES).select("name").eq("id", toThem.giver_entry_id).maybeSingle();
        message = `${a?.name ?? "Their Secret Santa"} had already seen their match and now has a new one — let them know to check again.`;
      }
    }
    refresh();
    return { message };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't remove them." };
  }
}
