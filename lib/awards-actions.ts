"use server";

import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { requireAdminSession } from "./admin-session";
import { getSupabase } from "./supabase";
import {
  AWARD_BY_SLUG,
  AWARD_CATEGORIES,
  AWARD_REASON_MAX,
  type AdminAwards,
  type AwardBallot,
  type AwardNominee,
  type AwardResult,
  type AwardStanding,
  type MyAwardVote,
} from "@/types/awards";

/**
 * The BURP Awards 2026. Nobody has to find themselves under the roster's
 * internal names. Instead:
 *   1. A signed-in member whose account is linked to their CRM person votes
 *      straight away.
 *   2. Anyone else enters their phone number, matched against the roster.
 *   3. If we don't know them, they leave their name; an admin matches it to
 *      the right person, which saves their number to the CRM (and links their
 *      account), so next time they get straight in.
 * Being recognised gives that browser the person's secret voter token (the
 * same token on every device). An admin can also copy someone's private link,
 * or reset the token to cut off old links.
 *
 * Each voter makes one pick per award (a pair for the pair awards) and can
 * change their mind until voting closes. They never see themselves on the
 * ballot. Results are only shown to admins — winners are revealed on the night.
 */

const VOTES = "award_votes";
const VOTERS = "award_voters";
const REQUESTS = "award_requests";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean = (s: string | null | undefined, max: number) => (s ?? "").trim().replace(/\s+/g, " ").slice(0, max);

function makeToken() {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(randomBytes(20), (b) => alphabet[b % alphabet.length]).join("");
}

async function votingOpen(): Promise<boolean> {
  const { data } = await getSupabase().from("award_settings").select("voting_open").eq("id", 1).maybeSingle();
  return data?.voting_open ?? true;
}

/** Everyone who can vote and be voted for: the roster minus inactive people. */
async function roster(): Promise<(AwardNominee & { phone: string | null })[]> {
  const { data } = await getSupabase().from("people").select("id, full_name, phone").neq("status", "inactive").order("full_name");
  return (data ?? []).map((p) => ({ id: p.id, name: p.full_name, phone: p.phone }));
}

/**
 * The last 9 digits of a phone number, or null if it's too short. Comparing
 * these ignores how the number was written: "+44 7700 900123", "07700900123"
 * and "447700900123" all match.
 */
function phoneKey(raw: string | null | undefined): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  return digits.length >= 9 ? digits.slice(-9) : null;
}

const phoneEnding = (raw: string | null) => (raw ?? "").replace(/\D/g, "").slice(-2);

async function tokenFor(personId: string): Promise<string | null> {
  const supabase = getSupabase();
  const { data: existing } = await supabase.from(VOTERS).select("token").eq("person_id", personId).maybeSingle();
  if (existing) return existing.token;
  const token = makeToken();
  const { error } = await supabase.from(VOTERS).insert({ person_id: personId, token });
  if (!error) return token;
  // Two devices racing: the other insert won, so use its token.
  const { data: again } = await supabase.from(VOTERS).select("token").eq("person_id", personId).maybeSingle();
  return again?.token ?? null;
}

/** The signed-in member behind a browser access token, or null. */
async function memberId(accessToken: string | null | undefined): Promise<string | null> {
  if (!accessToken) return null;
  try {
    const { data } = await getSupabase().auth.getUser(accessToken);
    return data.user?.id ?? null;
  } catch {
    return null;
  }
}

/** The person a voter token belongs to, or null. */
async function voterFor(token: string | null | undefined): Promise<string | null> {
  if (!token || token.length > 64) return null;
  const { data } = await getSupabase().from(VOTERS).select("person_id").eq("token", token).maybeSingle();
  return data?.person_id ?? null;
}

export async function getAwardBallot(token: string | null, accessToken: string | null): Promise<AwardBallot> {
  const supabase = getSupabase();
  const [open, people, fromToken, userId] = await Promise.all([votingOpen(), roster(), voterFor(token), memberId(accessToken)]);

  let selfId = fromToken;
  let newToken: string | undefined;
  let viaAccount = false;
  if (!selfId && userId) {
    // Signed in and linked to their CRM person: straight in.
    const { data: linked } = await supabase.from("people").select("id").eq("linked_user_id", userId).neq("status", "inactive").maybeSingle();
    if (linked) {
      newToken = (await tokenFor(linked.id)) ?? undefined;
      if (newToken) {
        selfId = linked.id;
        viaAccount = true;
      }
    }
  }

  const self = selfId ? people.find((p) => p.id === selfId) : undefined;
  if (!self) {
    let waiting = false;
    if (userId) {
      const { data: req } = await supabase.from(REQUESTS).select("id").eq("user_id", userId).maybeSingle();
      waiting = !!req;
    }
    return { state: "choose", open, signedIn: !!userId, waiting };
  }

  const { data: mine } = await supabase.from(VOTES).select("category, nominee_id, partner_id, reason").eq("voter_person_id", self.id);
  const votes: Record<string, MyAwardVote> = {};
  for (const v of mine ?? []) votes[v.category] = { nominee_id: v.nominee_id, partner_id: v.partner_id, reason: v.reason };

  const ending = phoneEnding(self.phone);
  return {
    state: "ready",
    open,
    token: newToken,
    identity: viaAccount || !ending ? "your BURP account" : `the number ending ••${ending}`,
    nominees: people.filter((p) => p.id !== self.id).map(({ id, name }) => ({ id, name })),
    votes,
  };
}

/**
 * Start (or pick up) your ballot by entering your phone number. A number we
 * don't know comes back as notFound (with waiting if they've already left
 * their name for an admin).
 */
export async function startAwardBallotByPhone(
  phone: string
): Promise<{ token?: string; notFound?: boolean; waiting?: boolean; error?: string }> {
  try {
    const key = phoneKey(phone);
    if (!key) return { error: "Enter your full phone number, the one you use for WhatsApp." };
    if (!(await votingOpen())) return { error: "Voting has closed — thank you!" };

    const matches = (await roster()).filter((p) => phoneKey(p.phone) === key);
    if (matches.length > 1) return { error: "That number is saved for more than one person — please ask an admin to sort it out." };
    if (matches.length === 0) {
      const { data: req } = await getSupabase().from(REQUESTS).select("id").eq("phone_key", key).maybeSingle();
      return { notFound: true, waiting: !!req };
    }

    const token = await tokenFor(matches[0].id);
    return token ? { token } : { error: "Couldn't start your ballot. Please try again." };
  } catch {
    return { error: "Couldn't start your ballot. Please try again." };
  }
}

/**
 * "We don't know you yet": leave your name (and number, or your signed-in
 * account) for an admin to match to the right person.
 */
export async function requestAwardMatch(input: {
  name: string;
  phone?: string | null;
  accessToken?: string | null;
}): Promise<{ error?: string }> {
  try {
    const name = clean(input.name, 60);
    if (name.length < 2) return { error: "Add your first and last name." };
    if (!(await votingOpen())) return { error: "Voting has closed — thank you!" };

    const userId = await memberId(input.accessToken);
    const key = phoneKey(input.phone);
    if (!userId && !key) return { error: "Enter your phone number first." };

    const row = { name, phone: key ? clean(input.phone, 30) : null, phone_key: key, user_id: userId };
    const supabase = getSupabase();
    const { error } = userId
      ? await supabase.from(REQUESTS).upsert(row, { onConflict: "user_id" })
      : await supabase.from(REQUESTS).upsert(row, { onConflict: "phone_key" });
    // Already waiting under the same number from another request: that's fine.
    if (error && error.code !== "23505") return { error: "Couldn't send your name. Please try again." };
    revalidatePath("/admin");
    return {};
  } catch {
    return { error: "Couldn't send your name. Please try again." };
  }
}

export async function castAwardVote(
  token: string | null,
  input: { category: string; nominee_id: string; partner_id?: string | null; reason?: string | null }
): Promise<{ error?: string }> {
  try {
    const voter = await voterFor(token);
    if (!voter) return { error: "Your ballot link isn't valid any more — refresh the page and start again." };

    const award = AWARD_BY_SLUG.get(input.category);
    if (!award) return { error: "That award doesn't exist." };
    if (!(await votingOpen())) return { error: "Voting has closed — thank you for taking part!" };

    const picks = [input.nominee_id, ...(award.pair ? [input.partner_id ?? ""] : [])];
    if (!picks.every((id) => UUID.test(id))) return { error: award.pair ? "Pick two people for this one." : "Pick someone first." };
    if (award.pair && picks[0] === picks[1]) return { error: "Pick two different people." };
    if (picks.includes(voter)) return { error: "Nice try — you can't vote for yourself 😄" };

    const valid = new Set((await roster()).map((p) => p.id));
    if (!picks.every((id) => valid.has(id))) return { error: "That person isn't on the list any more — refresh and try again." };

    // Store pairs in a fixed order so "A & B" and "B & A" count as the same pair.
    const [nominee_id, partner_id] = award.pair ? [...picks].sort() : [picks[0], null];
    const reason = clean(input.reason, AWARD_REASON_MAX) || null;

    const { error } = await getSupabase()
      .from(VOTES)
      .upsert(
        { voter_person_id: voter, category: award.slug, nominee_id, partner_id, reason, updated_at: new Date().toISOString() },
        { onConflict: "voter_person_id,category" }
      );
    return error ? { error: "Couldn't save your vote. Please try again." } : {};
  } catch {
    return { error: "Couldn't save your vote. Please try again." };
  }
}

export async function clearAwardVote(token: string | null, category: string): Promise<{ error?: string }> {
  try {
    const voter = await voterFor(token);
    if (!voter) return { error: "Your ballot link isn't valid any more — refresh the page." };
    if (!(await votingOpen())) return { error: "Voting has closed." };
    const { error } = await getSupabase().from(VOTES).delete().eq("voter_person_id", voter).eq("category", category);
    return error ? { error: "Couldn't clear that vote." } : {};
  } catch {
    return { error: "Couldn't clear that vote." };
  }
}

// ── Admin ────────────────────────────────────────────────────────────────

/** Edit distance between two short strings (for "Enoch" vs "Enioch"). */
function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

/** Roster people whose name looks like what someone typed, best first. */
function suggestMatches(typed: string, people: AwardNominee[]): string[] {
  const words = (n: string) => n.toLowerCase().replace(/[^a-z\s'-]/g, "").split(/\s+/).filter((w) => w.length > 1);
  const typedWords = words(typed);
  const close = (a: string, b: string) =>
    a === b || (a.length >= 3 && b.startsWith(a.slice(0, Math.max(3, a.length - 1)))) || (b.length >= 3 && a.startsWith(b.slice(0, Math.max(3, b.length - 1)))) || distance(a, b) <= (Math.min(a.length, b.length) >= 5 ? 2 : 1);
  return people
    .map((p) => {
      const pw = words(p.name);
      const score = typedWords.reduce((n, t) => n + (pw.some((w) => close(t, w)) ? 1 : 0), 0) + (close(typedWords[0] ?? "", pw[0] ?? "") ? 1 : 0);
      return { id: p.id, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((x) => x.id);
}

async function tally(): Promise<Omit<AdminAwards, "open">> {
  const supabase = getSupabase();
  const [{ data: votes }, { data: people }, { data: voters }, { data: requests }, active] = await Promise.all([
    supabase.from(VOTES).select("voter_person_id, category, nominee_id, partner_id, reason"),
    supabase.from("people").select("id, full_name"),
    supabase.from(VOTERS).select("person_id, token"),
    supabase.from(REQUESTS).select("id, name, phone, user_id, created_at").order("created_at"),
    roster(),
  ]);
  const nameOf = new Map((people ?? []).map((p) => [p.id, p.full_name as string]));

  const results: AwardResult[] = AWARD_CATEGORIES.map((award) => {
    const rows = (votes ?? []).filter((v) => v.category === award.slug);
    const byKey = new Map<string, AwardStanding>();
    for (const v of rows) {
      const ids = [v.nominee_id, v.partner_id].filter(Boolean) as string[];
      const key = ids.join("+");
      const s = byKey.get(key) ?? { key, names: ids.map((id) => nameOf.get(id) ?? "Someone"), votes: 0, reasons: [] };
      s.votes += 1;
      if (v.reason) s.reasons.push(v.reason);
      byKey.set(key, s);
    }
    const standings = [...byKey.values()].sort((a, b) => b.votes - a.votes || a.names.join().localeCompare(b.names.join()));
    return { slug: award.slug, totalVotes: rows.length, standings };
  });

  const tokenOf = new Map((voters ?? []).map((v) => [v.person_id, v.token as string]));
  const countOf = new Map<string, number>();
  for (const v of votes ?? []) countOf.set(v.voter_person_id, (countOf.get(v.voter_person_id) ?? 0) + 1);

  return {
    voterCount: countOf.size,
    results,
    people: active.map((p) => ({ id: p.id, name: p.name, phone: p.phone, token: tokenOf.get(p.id) ?? null, voted: countOf.get(p.id) ?? 0 })),
    requests: (requests ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      phone: r.phone,
      signedIn: !!r.user_id,
      created_at: r.created_at,
      suggestions: suggestMatches(r.name, active),
    })),
  };
}

export async function adminGetAwards(): Promise<AdminAwards> {
  await requireAdminSession();
  try {
    const [open, t] = await Promise.all([votingOpen(), tally()]);
    return { open, ...t };
  } catch {
    return { open: false, voterCount: 0, results: [], people: [], requests: [] };
  }
}

export async function adminSetAwardVotingOpen(open: boolean): Promise<{ error?: string }> {
  await requireAdminSession();
  const { error } = await getSupabase().from("award_settings").upsert({ id: 1, voting_open: open });
  if (error) return { error: "Couldn't update voting." };
  revalidatePath("/admin");
  return {};
}

/** A private voting link for someone, so they skip the name picker. */
export async function adminGetAwardLink(personId: string): Promise<{ token?: string; error?: string }> {
  await requireAdminSession();
  if (!UUID.test(personId)) return { error: "Unknown person." };
  const token = await tokenFor(personId);
  if (!token) return { error: "Couldn't make a link for them." };
  revalidatePath("/admin");
  return { token };
}

/** Save a phone number to someone's CRM record, refusing one already saved for someone else. */
async function savePersonPhone(personId: string, phone: string): Promise<{ error?: string }> {
  const value = phone.trim().slice(0, 30);
  const key = phoneKey(value);
  if (value && !key) return { error: "That number looks too short." };

  const supabase = getSupabase();
  if (key) {
    const { data: others } = await supabase.from("people").select("id, full_name, phone").neq("id", personId).not("phone", "is", null);
    const clash = (others ?? []).find((p) => phoneKey(p.phone) === key);
    if (clash) return { error: `That number is already saved for ${clash.full_name}.` };
  }
  const { error } = await supabase.from("people").update({ phone: value || null, updated_at: new Date().toISOString() }).eq("id", personId);
  return error ? { error: "Couldn't save the number." } : {};
}

/** Save someone's phone number (to the CRM) so they can start voting with it. */
export async function adminSetPersonPhone(personId: string, phone: string): Promise<{ error?: string }> {
  await requireAdminSession();
  if (!UUID.test(personId)) return { error: "Unknown person." };
  const res = await savePersonPhone(personId, phone);
  if (!res.error) revalidatePath("/admin");
  return res;
}

/**
 * Match a waiting request to the right person: saves their number to the CRM
 * and, if they asked while signed in, links their account to that person.
 */
export async function adminMatchAwardRequest(requestId: string, personId: string): Promise<{ error?: string }> {
  await requireAdminSession();
  if (!UUID.test(requestId) || !UUID.test(personId)) return { error: "Unknown request." };
  const supabase = getSupabase();
  const { data: req } = await supabase.from(REQUESTS).select("phone, user_id").eq("id", requestId).maybeSingle();
  if (!req) return { error: "That request has already been handled." };
  const { data: person } = await supabase.from("people").select("full_name, phone, linked_user_id").eq("id", personId).maybeSingle();
  if (!person) return { error: "Unknown person." };

  if (req.phone && phoneKey(person.phone) !== phoneKey(req.phone)) {
    const res = await savePersonPhone(personId, req.phone);
    if (res.error) return res;
  }
  if (req.user_id && person.linked_user_id !== req.user_id) {
    if (person.linked_user_id) return { error: `${person.full_name} is already linked to a different account.` };
    const { error } = await supabase
      .from("people")
      .update({ linked_user_id: req.user_id, updated_at: new Date().toISOString() })
      .eq("id", personId);
    if (error) {
      return { error: error.code === "23505" ? "That account is already linked to someone else in the CRM." : "Couldn't link their account." };
    }
  }
  await supabase.from(REQUESTS).delete().eq("id", requestId);
  revalidatePath("/admin");
  return {};
}

export async function adminDismissAwardRequest(requestId: string): Promise<{ error?: string }> {
  await requireAdminSession();
  if (!UUID.test(requestId)) return { error: "Unknown request." };
  const { error } = await getSupabase().from(REQUESTS).delete().eq("id", requestId);
  if (error) return { error: "Couldn't dismiss it." };
  revalidatePath("/admin");
  return {};
}

/** Cut off someone's ballot (and any link sent to them). Their votes are deleted with it. */
export async function adminResetAwardVoter(personId: string): Promise<{ error?: string }> {
  await requireAdminSession();
  if (!UUID.test(personId)) return { error: "Unknown person." };
  const { error } = await getSupabase().from(VOTERS).delete().eq("person_id", personId);
  if (error) return { error: "Couldn't reset that name." };
  revalidatePath("/admin");
  return {};
}
