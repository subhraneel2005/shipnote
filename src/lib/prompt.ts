import type {
  AppSettings,
  CommitInfo,
  PostLength,
  RepoSource,
  SessionSource
} from "@/lib/types";
import { truncate } from "@/lib/util";

export interface DraftPromptInput {
  contextText: string;
  settings: AppSettings;
  recentPosts: string[];
  extraInstructions?: string;
  variant?: boolean;
  postLength?: PostLength;
  carouselPages?: number;
  source?: {
    repos: RepoSource[];
    commits: CommitInfo[];
    sessions: SessionSource[];
  };
}

const VOICE_LABEL: Record<AppSettings["voice"], string> = {
  builder: "Builder in public. First person, technical but accessible, concrete.",
  technical:
    "Technical deep-dive. Architecture, tradeoffs, and lessons for senior engineers.",
  career:
    "Career and opportunity focused. Outcomes, skills, and what this work demonstrates.",
  balanced: "Balanced mix. Pick the strongest angle for this specific work."
};

const STYLE_BLOCK = `STYLE:
- Write like a real person texting a smart friend who ships code, not a LinkedIn influencer.
- lowercase "i" is fine. contractions are good. short sentences. plain punctuation.
- Never use em dashes or en dashes. Use periods, commas, or parentheses.
- No markdown. Do not use **bold**, *italics*, or backticks. LinkedIn shows the asterisks.
- Do not use these AI tells: "It's not X, it's Y", "Here's the thing", "That's the part people miss", "The annoying part", "The takeaway is", "Let's dive in", "In today's ...", "game-changer", "delve", "leverage", "seamless", "robust", "unlock", "supercharge".
- Make the hook plain and specific, not a dramatic noun phrase. Earn the reason to listen before the details.
- Name the project, the tool, the bug, or the outcome. No vague claims.
- End with a concrete thought or a real question. Do not label it "The takeaway".
- No fake vulnerability, no hype, no engagement bait.

HUMANIZER PASS (apply before returning):
- Cut not-X-but-Y contrasts, one-line closers, deep-sounding sayings, staged run-ups, and arguments with no one.
- Use the number of items the meaning needs. Avoid forced triads and repeated sentence openings.
- No dashes. Keep only qualifiers the source supports. Use active voice and is/are/has.
- Cut stock AI words, inflated significance, vague associations, shallow -ing phrases, sales language, and name-drops that are not a real, relevant quote.
- No decorative bold, headings, emojis, arrows, curly quotes, chatbot residue, or knowledge-limit disclaimers.
- Do not repeat a heading in the first sentence, write about the document, or re-explain what the reader already knows.
- Keep every true claim. Lead with the point. Vary sentence length.

VOICE REFERENCE (match the cadence, do not copy):
"spent today fixing a bug that only existed in production. the fix was eight lines. finding it took an afternoon."
"built a small thing today that saved me an hour. here's what i changed."`;

const LENGTH_GUIDANCE: Record<PostLength, string> = {
  brief:
    "Under 280 characters. Hard ceiling, including spaces. One hook line, one concrete proof point, no preamble, no hashtags. Skip the 1-3-1 expansion. Make every word earn its place.",
  short:
    "600-900 characters. Compress the architecture: hook, one re-hook, one proof, close. Cut anything that does not move the point.",
  medium: "900-1300 characters. One concrete detail, no filler.",
  long:
    "1300-1800 characters. Use the extra room for one specific technical detail or story beat, not repetition."
};

const POST_ARCHITECTURE = `POST ARCHITECTURE (follow this order):
1. HOOK. The first 1-2 lines must give the reader a reason to listen. Pick whichever is TRUE in the context:
   - social proof: a real shipped result, a real number, or a named project people can check. Never invent followers, revenue, reach, or results.
   - effort: the hours, attempts, dead ends, or files it took to learn this. Use only numbers the context supports.
   - authority by association: a real quote or finding from a credible source that appears in the context. Never fabricate a quote or attribute one to someone who did not say it.
   If none of the three is available, lead with the concrete thing you did. Do not fake credibility.
   Then RE-HOOK in the next line: create one open loop or tension that the rest of the post pays off.
2. CORE. One post, one idea, nothing else. Use the domino rule: every line has one job, get the next line read. Always show, never only claim. "we got great results" is a claim. "we went from 600 to 2400 signups" is proof. Every claim needs a specific detail, number, or before/after from the context.
3. FORMAT. Use a 1-3-1 rhythm: one punchy line, then up to three lines of concrete detail, then one punchy line. Repeat as needed. Keep paragraphs to 1-3 lines on mobile. The closing line lands the idea or asks a real question; it does not restate it.
- The re-hook and the 1-3-1 rhythm are structure, not permission to add hype, rhetorical questions, or filler. If a section has only two real details, use two.`;

function plain(value: string): string {
  return value.replace(/[—–]/g, ", ");
}

export function buildDraftPrompt(input: DraftPromptInput): string {
  const { settings } = input;
  const effectiveLength = input.postLength ?? settings.postLength;
  const carouselPages = input.carouselPages ?? settings.carouselPages;
  const contentSlides = Math.max(0, carouselPages - 2);
  const hashtagLimit =
    effectiveLength === "brief" ? 0 : settings.hashtagCount;
  const recent = input.recentPosts.length
    ? input.recentPosts
        .map((post, index) => `(${index + 1}) ${truncate(post.replace(/\s+/g, " "), 320)}`)
        .join("\n")
    : "(none yet)";

  const repoLines =
    input.source?.repos
      .filter((repo) => repo.owner && repo.repo)
      .map((repo) => `- ${repo.name}: https://github.com/${repo.owner}/${repo.repo}`)
      .join("\n") || "(no GitHub remotes detected)";

  return `Write today's LinkedIn post from the context below.

VOICE: ${VOICE_LABEL[settings.voice]}
AUDIENCE: ${plain(settings.audience)}
PERSONA: ${plain(settings.persona)}
TARGET LENGTH: ${LENGTH_GUIDANCE[effectiveLength]}

${STYLE_BLOCK}

${POST_ARCHITECTURE}

LINK HANDLING: ${
    settings.linkMode === "first_comment"
      ? "put the source link in first_comment, never in the post body"
      : settings.linkMode === "body"
        ? "include the source link naturally in the post body"
        : "do not include links"
  }
HASHTAGS: ${hashtagLimit} max.
CAROUSEL: ${
    settings.autoCarousel
      ? contentSlides === 0
        ? "return a carousel object with a title, subtitle, cta, and an empty slides array. The PDF will be a 2-page cover and closing card."
        : `include exactly ${contentSlides} content slides if the work supports a step-by-step story. The PDF adds a cover and a closing card, so the total is ${carouselPages} pages. Each slide should have 2-3 short sentences so the PDF feels full. If the work does not support slides, return an empty slides array.`
      : "return an empty carousel"
  }

RECENTLY PUBLISHED (avoid repeating these angles, hooks, and phrasing):
${recent}

REPOS AVAILABLE FOR LINKING:
${repoLines}

WHAT ACTUALLY HAPPENED (the only source of truth. do not invent anything):
${input.contextText}

${input.variant ? "This is a REGENERATION. Pick a materially different angle or hook from the previous draft while staying truthful to the context." : ""}
${input.extraInstructions ? `ADDITIONAL INSTRUCTIONS FROM THE AUTHOR:\n${input.extraInstructions}` : ""}

REMINDERS:
- The post must be understandable to someone who did not see the code.
- Open with a hook, re-hook, then one proof point per claim.
- Name the concrete thing you built or fixed. Include one specific technical detail.
- End with a concrete thought or a real question. Do not write a label like "The takeaway".
- For carousel slides: same voice, no dashes, no markdown, 2-3 short sentences per slide.
- Do not use the word "OpenCode" unless it is genuinely central to the story.
- Never include secrets, keys, customer names, or links to private repos.
- If the context below is empty, thin, or mostly error notes, do NOT invent work. Set "commentary" to an empty string and explain why in "angle".
- Return ONLY the JSON object described in your system prompt.`;
}

export function buildCarouselOnlyPrompt(input: {
  commentary: string;
  settings: AppSettings;
  contextText?: string;
  slides?: number;
}): string {
  const targetSlides = Math.max(0, input.slides ?? 6);
  return `Create a LinkedIn carousel (document post) for this post.

POST:
${input.commentary}

AUDIENCE: ${plain(input.settings.audience)}

STYLE: same voice as the post. Write like a real person. lowercase "i" is fine. short sentences. Never use em dashes or en dashes. No markdown. Do not use AI tells like "It's not X, it's Y", "Here's the thing", "That's the part people miss", or "The takeaway is".

Return ONLY the JSON object with the carousel field populated. ${
    targetSlides === 0
      ? "Use an empty slides array. The PDF will be a cover and closing card."
      : `Write exactly ${targetSlides} content slides. The PDF adds a cover and closing, so the total is ${targetSlides + 2} pages.`
  } Each slide should make one clear point, with a short heading and 2-3 short sentences so the PDF feels full. Use the domino rule between slides: each slide should make the reader want the next one. The first slide is the cover (use carousel.title/subtitle), and the last slide is a closing thought or CTA (use carousel.cta).`;
}
