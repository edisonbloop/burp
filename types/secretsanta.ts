/**
 * How a pairing came about. "self_pick" is made when a person reveals their
 * own match. Admin pairings start as "auto_match" / "manual" and become
 * "*_seen" once the giver has revealed them, which locks their name.
 */
export type AssignmentMethod =
  | "self_pick"
  | "auto_match"
  | "manual"
  | "auto_match_seen"
  | "manual_seen";

export interface SecretSantaRound {
  id: string;
  year: number;
  is_active: boolean;
  created_at: string;
}

export interface SecretSantaAssignment {
  id: string;
  round_id: string;
  giver_person_id: string;
  recipient_person_id: string;
  assigned_method: AssignmentMethod;
  created_at: string;
}

/** Admin oversight view: a full assignment row joined with names. */
export interface SecretSantaMappingRow {
  id: string;
  giver_person_id: string;
  giver_name: string;
  recipient_person_id: string;
  recipient_name: string;
  assigned_method: AssignmentMethod;
}

/** One name on the public "who are you?" list. */
export interface SecretSantaName {
  id: string;
  name: string;
  /** Someone has already revealed this person's match. */
  taken: boolean;
}

/** What a visitor to the Secret Santa page sees. Never the full mapping. */
export type SecretSantaView =
  | { state: "no_round" }
  | { state: "choose"; roundYear: number; isActive: boolean; names: SecretSantaName[] }
  | { state: "assigned"; roundYear: number; giverName: string; recipientName: string };
