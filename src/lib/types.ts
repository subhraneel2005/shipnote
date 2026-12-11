export type DraftStatus = "draft" | "published" | "failed" | "discarded";

export type PostLength = "brief" | "short" | "medium" | "long";

export type MediaKind = "none" | "image" | "document";

export interface SessionInfo {
  id: string;
  title: string;
  directory: string;
  projectId: string;
  worktree: string;
  timeCreated: number;
  timeUpdated: number;
  cost: number;
  tokensInput: number;
  tokensOutput: number;
  messageCount?: number;
  repo?: RepoInfo | null;
  selected?: boolean;
}

export interface RepoInfo {
  path: string;
  name: string;
  remote: string | null;
  owner: string | null;
  repo: string | null;
  defaultBranch?: string | null;
}

export interface CommitInfo {
  sha: string;
  message: string;
  date: string;
  author?: string;
  url?: string;
  repo?: string;
}

export interface CarouselSlide {
  heading: string;
  body: string;
}

export interface CarouselData {
  title: string;
  subtitle?: string;
  slides: CarouselSlide[];
  cta?: string;
}

export interface GeneratedPost {
  angle: string;
  hook?: string;
  commentary: string;
  hashtags: string[];
  first_comment?: string;
  carousel?: CarouselData | null;
  image_prompt?: string;
  why_it_works?: string;
}

export interface DraftRow {
  id: string;
  created_at: number;
  updated_at: number;
  status: DraftStatus;
  commentary: string;
  hashtags: string | null;
  first_comment: string | null;
  angle: string | null;
  reasoning: string | null;
  media_kind: MediaKind;
  media_path: string | null;
  media_alt: string | null;
  media_title: string | null;
  carousel_json: string | null;
  carousel_theme: string | null;
  carousel_pages: number | null;
  post_length: string | null;
  source_sessions: string | null;
  source_repos: string | null;
  commits_json: string | null;
  context_text: string | null;
  instructions: string | null;
  model: string | null;
  linkedin_urn: string | null;
  linkedin_url: string | null;
  published_at: number | null;
  error: string | null;
  warnings: string | null;
}

export interface ParsedDraft extends Omit<DraftRow, "hashtags" | "carousel_json" | "source_sessions" | "source_repos" | "commits_json" | "warnings"> {
  hashtags: string[];
  carousel: CarouselData | null;
  sourceSessions: SessionSource[];
  sourceRepos: RepoSource[];
  commits: CommitInfo[];
  warnings: string[];
}

export interface SessionSource {
  id: string;
  title: string;
  directory: string;
  worktree?: string;
  messageCount?: number;
}

export interface RepoSource {
  path: string;
  name: string;
  owner?: string | null;
  repo?: string | null;
  commitCount?: number;
}

export interface LinkedInConnection {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
  scope: string | null;
  memberUrn: string | null;
  memberName: string | null;
  memberPicture: string | null;
  memberHeadline: string | null;
  connectedAt: number;
}

export interface AppSettings {
  model: string;
  voice: "builder" | "technical" | "career" | "balanced";
  audience: string;
  persona: string;
  timezone: string;
  draftTime: string;
  cadence: "weekdays" | "daily";
  linkMode: "first_comment" | "body" | "none";
  maxContextChars: number;
  hashtagCount: number;
  linkedinVersion: string;
  autoCarousel: boolean;
  includeRepoNames: boolean;
  postLength: PostLength;
  carouselTheme: string;
  carouselPages: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  model: "opencode-go/deepseek-v4.1-flash",
  voice: "builder",
  audience:
    "software engineers, technical founders, and engineering hiring managers",
  persona:
    "i'm a builder who ships AI/ML and full-stack projects in public. i care about real implementations, tradeoffs, and lessons learned, not hype.",
  timezone: "Asia/Kolkata",
  draftTime: "09:30",
  cadence: "weekdays",
  linkMode: "first_comment",
  maxContextChars: 24000,
  hashtagCount: 4,
  linkedinVersion: process.env.LINKEDIN_VERSION || "202601",
  autoCarousel: true,
  includeRepoNames: true,
  postLength: "medium",
  carouselTheme: "desk",
  carouselPages: 8
};
