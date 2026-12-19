export const AWARD_REASON_MAX = 140;

export interface AwardCategory {
  slug: string;
  title: string;
  /** What the award recognises; some awards are just a title. */
  blurb: string | null;
  verse: string | null;
  /** Pair awards ask for two people. */
  pair?: boolean;
  /** A lighter-hearted award: shown with a wink. */
  fun?: boolean;
  emoji: string;
}

/** The BURP Awards 2026, in the order of the official list. */
export const AWARD_CATEGORIES: AwardCategory[] = [
  {
    slug: "mary",
    title: "The Mary Award",
    emoji: "🕯️",
    blurb: "The most consistent member — faithfully shows up, takes part regularly and rarely misses a Bible study.",
    verse: "Luke 10:39",
  },
  {
    slug: "berean",
    title: "The Berean Award",
    emoji: "📜",
    blurb: "The one who checks everything against Scripture, always asks “Where is it in the Bible?” and keeps us rooted in the Word.",
    verse: "Acts 17:11",
  },
  {
    slug: "thomas",
    title: "The Thomas Award",
    emoji: "🔍",
    blurb: "The most inquisitive member — asks the hard questions, challenges assumptions and wants biblical evidence.",
    verse: "John 20:24–29",
  },
  {
    slug: "barnabas",
    title: "The Barnabas Award",
    emoji: "🤝",
    blurb: "The most encouraging member — motivates others, checks up on people and cheers everyone along their journey.",
    verse: "Acts 4:36–37",
  },
  {
    slug: "timothy",
    title: "The Timothy Award",
    emoji: "🌱",
    blurb: "The youngest or newest member who has shown remarkable growth, enthusiasm, commitment and involvement.",
    verse: "1 Timothy 4:12",
  },
  {
    slug: "evangelist",
    title: "The Evangelist Award",
    emoji: "📣",
    blurb: "The member who has invited and brought the most people into the BURP community.",
    verse: "2 Timothy 4:5",
  },
  {
    slug: "martha",
    title: "The Martha Award",
    emoji: "🍽️",
    blurb: "The most dedicated server — always willing to help and make sure everyone is comfortable, especially at hangouts.",
    verse: "Luke 10:38–42",
  },
  { slug: "facilitator", title: "Facilitator of the Year", emoji: "🎙️", blurb: "The facilitator who led us best this year.", verse: null },
  { slug: "unofficial-admin", title: "The Unofficial Admin Award", emoji: "🗝️", blurb: "Not an admin — but you’d never know it.", verse: null },
  { slug: "most-influential", title: "The Most Influential Member", emoji: "✨", blurb: "The member whose voice and example shaped the group most.", verse: null },
  {
    slug: "paul-and-barnabas",
    title: "The Paul and Barnabas Award",
    emoji: "👥",
    blurb: "The best pair — two members who connect, collaborate, back each other up and always seem to be on the same wavelength.",
    verse: "Acts 13:2–3",
    pair: true,
  },
  { slug: "best-ship", title: "The Best Ship Award", emoji: "💞", blurb: "The pairing the group can’t stop shipping.", verse: null, pair: true, fun: true },
  { slug: "i-am-admin", title: "Most “I am admin” Admin", emoji: "👑", blurb: "The admin who never lets you forget it.", verse: null, fun: true },
  { slug: "cooperative-reader", title: "Most Cooperative Bible Reader", emoji: "📖", blurb: "Always ready when it’s their turn to read.", verse: null, fun: true },
  { slug: "frequent-sleeper", title: "Most Frequent Sleeper (on the calls)", emoji: "😴", blurb: "Present on the call. Present in spirit. Eyes… debatable.", verse: null, fun: true },
];

export const AWARD_BY_SLUG = new Map(AWARD_CATEGORIES.map((c) => [c.slug, c]));

export interface AwardNominee {
  id: string;
  name: string;
}

export interface MyAwardVote {
  nominee_id: string;
  partner_id: string | null;
  reason: string | null;
}

export type AwardBallot =
  /** Not recognised yet: sign in, or enter a phone number. */
  | {
      state: "choose";
      open: boolean;
      /** Signed in, but the account isn't linked to anyone in the roster yet. */
      signedIn: boolean;
      /** They've already left their name for an admin to match. */
      waiting: boolean;
    }
  | {
      state: "ready";
      open: boolean;
      /** Set when recognised by sign-in: keep it so votes can be saved. */
      token?: string;
      /** How they were recognised, e.g. "the number ending ••34" — never their roster name. */
      identity: string;
      /** Everyone you can vote for (never yourself). */
      nominees: AwardNominee[];
      votes: Record<string, MyAwardVote>;
    };

/** One nominee (or pair) in a category's results. */
export interface AwardStanding {
  key: string;
  names: string[];
  votes: number;
  reasons: string[];
}

export interface AwardResult {
  slug: string;
  totalVotes: number;
  standings: AwardStanding[];
}

export interface AdminAwardVoter {
  id: string;
  name: string;
  phone: string | null;
  /** Null until they start voting or an admin copies their link. */
  token: string | null;
  /** How many awards they've voted in. */
  voted: number;
}

/** Someone we didn't recognise, waiting for an admin to say who they are. */
export interface AdminAwardRequest {
  id: string;
  /** What they typed. */
  name: string;
  phone: string | null;
  /** They asked while signed in: matching also links their account. */
  signedIn: boolean;
  created_at: string;
  /** Roster people whose names look similar, best first. */
  suggestions: string[];
}

export interface AdminAwards {
  open: boolean;
  voterCount: number;
  results: AwardResult[];
  people: AdminAwardVoter[];
  requests: AdminAwardRequest[];
}
