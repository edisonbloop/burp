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
 * The BURP Awards 2026 — no sign-in. People identify themselves with their
 * phone number, matched against the CRM roster (everyone not marked inactive),
 * so nobody has to find themselves under the roster's internal names. A match
 * gives that browser the person's secret voter token (the same token on every
 * device, so they can switch phones). An admin can also send someone a private
 * link carrying the token, or reset it to cut off old links.
 *
 * Each voter makes one pick per award (a pair for the pair awards) and can
 * change their mind until voting closes. They never see themselves on the
 * ballot. Results are only shown to admins — winners are revealed on the night.
 */

const VOTES = "award_votes";
const VOTERS = "award_voters";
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

/** The person a voter token belongs to, or null. */
async function voterFor(token: string | null | undefined): Promise<string | null> {
  if (!token || token.length > 64) return null;
  const { data } = await getSupabase().from(VOTERS).select("person_id").eq("token", token).maybeSingle();
  return data?.person_id ?? null;
}

export async function getAwardBallot(token: string | null): Promise<AwardBallot> {
  const [open, people, me] = await Promise.all([votingOpen(), roster(), voterFor(token)]);
  const self = me ? people.find((p) => p.id === me) : undefined;
  if (!self) return { state: "choose", open };

  const { data: mine } = await getSupabase().from(VOTES).select("category, nominee_id, partner_id, reason").eq("voter_person_id", self.id);
  const votes: Record<string, MyAwardVote> = {};
  for (const v of mine ?? []) votes[v.category] = { nominee_id: v.nominee_id, partner_id: v.partner_id, reason: v.reason };

  return {
    state: "ready",
    open,
    phoneEnding: phoneEnding(self.phone),
    nominees: people.filter((p) => p.id !== self.id).map(({ id, name }) => ({ id, name })),
    votes,
  };
}

/** Start (or pick up) your ballot by entering your phone number. */
export async function startAwardBallotByPhone(phone: string): Promise<{ token?: string; error?: string }> {
  try {
    const key = phoneKey(phone);
    if (!key) return { error: "Enter your full phone number, the one you use for WhatsApp." };
    if (!(await votingOpen())) return { error: "Voting has closed — thank you!" };

    const matches = (await roster()).filter((p) => phoneKey(p.phone) === key);
    if (matches.length === 0) {
      return { error: "We couldn't find that number. Try it another way (with or without the country code), or ask an admin to add it." };
    }
    if (matches.length > 1) return { error: "That number is saved for more than one person — please ask an admin to sort it out." };

    const token = await tokenFor(matches[0].id);
    return token ? { token } : { error: "Couldn't start your ballot. Please try again." };
  } catch {
    return { error: "Couldn't start your ballot. Please try again." };
  }
}

export async function castAwardVote(
  token: string | null,
  input: { category: string; nominee_id: string; partner_id?: string | null; reason?: string | null }
): Promise<{ error?: string }> {
  try {
    const voter = await voterFor(token);
    if (!voter) return { error: "Your ballot link isn't valid any more — refresh the page and enter your number again." };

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

async function tally(): Promise<Omit<AdminAwards, "open">> {
  const supabase = getSupabase();
  const [{ data: votes }, { data: people }, { data: voters }, active] = await Promise.all([
    supabase.from(VOTES).select("voter_person_id, category, nominee_id, partner_id, reason"),
    supabase.from("people").select("id, full_name"),
    supabase.from(VOTERS).select("person_id, token"),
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
  };
}

export async function adminGetAwards(): Promise<AdminAwards> {
  await requireAdminSession();
  try {
    const [open, t] = await Promise.all([votingOpen(), tally()]);
    return { open, ...t };
  } catch {
    return { open: false, voterCount: 0, results: [], people: [] };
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

/** Save someone's phone number (to the CRM) so they can start voting with it. */
export async function adminSetPersonPhone(personId: string, phone: string): Promise<{ error?: string }> {
  await requireAdminSession();
  if (!UUID.test(personId)) return { error: "Unknown person." };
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
  if (error) return { error: "Couldn't save the number." };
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
