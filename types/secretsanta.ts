export const SANTA_NAME_MAX = 60;
export const SANTA_HINT_MAX = 200;

export interface SecretSantaRound {
  id: string;
  year: number;
  /** Joining is open. Closed automatically by the draw. */
  is_active: boolean;
  created_at: string;
}

/** Who someone is gifting, as the giver sees it. */
export interface SecretSantaMatch {
  name: string;
  hint: string | null;
}

/** What a visitor to /secret-santa sees. Never anyone else's pairing. */
export type SecretSantaView =
  | { state: "no_round" }
  | { state: "signed_out"; roundYear: number; joiningOpen: boolean; entrants: number }
  | {
      state: "signed_in";
      roundYear: number;
      joiningOpen: boolean;
      entrants: number;
      /** Has the admin drawn names yet? */
      drawn: boolean;
      /** The account's name, offered when joining. */
      accountName: string;
      me: { name: string; hint: string | null } | null;
      match: SecretSantaMatch | null;
    };

/** Admin: one person who joined. */
export interface AdminSantaEntry {
  id: string;
  name: string;
  hint: string | null;
  /** The account's own name, when it differs from the name they joined with. */
  accountName: string | null;
  joinedAt: string;
  paired: boolean;
}

/** Admin: one pairing. */
export interface AdminSantaPair {
  giverId: string;
  giverName: string;
  recipientName: string;
  seen: boolean;
}

export interface AdminSecretSanta {
  round: SecretSantaRound | null;
  entries: AdminSantaEntry[];
  pairs: AdminSantaPair[];
}
