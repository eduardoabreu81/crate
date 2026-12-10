// Shared catalog types: written by the crawler, read by the site.

export type PriceModel = "free" | "pwyw" | "paid" | "unknown";
export type Source = "github" | "gumroad" | "web";

export const CATEGORIES = ["Audio", "MIDI", "Generative", "AI", "Workflow", "Integration", "Fun"] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Download {
  name: string;
  url: string;
  size: number;
  downloads: number;
  tag: string;
  publishedAt: string;
}

export interface Extension {
  /** Stable id: "gh:owner/repo" or "seed:<slug>". */
  id: string;
  name: string;
  author: string;
  description: string;
  source: Source;
  /** Where the visitor gets it: latest .ablx asset, store page, or site. */
  getUrl: string | null;
  /** Source code / homepage. */
  url: string;
  repo?: string;
  stars?: number;
  /** Total .ablx release downloads (GitHub only). */
  downloads?: number;
  license?: string | null;
  openSource: boolean;
  price: PriceModel;
  categories: Category[];
  updatedAt?: string;
  createdAt?: string;
  latestVersion?: string;
  /** Latest .ablx assets (up to 5). */
  assets?: Download[];
  /** More than one manifest.json in the repo: a collection of extensions. */
  collection?: string[];
  archived?: boolean;
  /** 7-day download growth, when a snapshot that old exists. */
  trend7d?: number | null;
  image?: string;
  topics?: string[];
  /** package.json paths that depend on the SDK; lets the crawler re-check a repo search missed. */
  pkgPaths?: string[];
}

export interface Catalog {
  generatedAt: string;
  sources: { github: number; seeds: number };
  /** Oldest snapshot date used for trends, or null when history is too short. */
  trendSince: string | null;
  extensions: Extension[];
}

const RULES: [Category, RegExp][] = [
  ["AI", /\b(ai|llm|gpt|claude|openai|agent|mcp|elevenlabs|neural|machine.learning|onnx|model)s?\b/i],
  ["Integration", /\b(youtube|yt-dlp|soundcloud|freesound|bbc|spotify|osc|remote|controller|phone|wwise|tracker|polyend|discord|splice|email|browser)\b/i],
  ["Generative", /\b(generat\w*|random\w*|markov|euclid\w*|procedural|stochastic|morph\w*|variation\w*|mutat\w*)\b/i],
  ["MIDI", /\b(midi|chord\w*|melod\w*|notes?|arp\w*|harmon\w*|scales?|rhythm\w*|drum\w*|beats?|bass\s?line|sequenc\w*|groove|quantiz\w*)\b/i],
  ["Audio", /\b(audio|stems?|samples?|sampl\w*|\w*stretch\w*|slic\w*|silence|warp\w*|vocal\w*|sound\w*|render\w*|separat\w*|reverb|pitch|breakbeat|break\w*|waveform|wav|chop\w*|dereverb)\b/i],
  ["Workflow", /\b(renam\w*|organi[sz]\w*|colou?r\w*|tracks?|project\w*|export\w*|templates?|cues?|locators?|manag\w*|notes?pad|setlist|snapshot\w*|clean\w*|batch|workflow|tag\w*|todo)\b/i],
  ["Fun", /\b(game|rpg|trail|play\s?ful|memes?|toy)\b/i],
];

/** Up to two categories inferred from text; falls back to Workflow. */
export function inferCategories(text: string): Category[] {
  const hits = RULES.filter(([, re]) => re.test(text)).map(([c]) => c);
  const ordered = CATEGORIES.filter((c) => hits.includes(c));
  return (ordered.length ? ordered : (["Workflow"] as Category[])).slice(0, 2);
}
