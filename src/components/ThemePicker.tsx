"use client";

import { CAROUSEL_THEMES, type CarouselTheme } from "@/lib/carousel-themes";
import { cn } from "@/lib/utils";

function CharacterGlyph({ theme }: { theme: CarouselTheme }) {
  if (!theme.character) return null;

  const body = theme.panel || theme.text;
  const detail = theme.accent;
  const ink = theme.text;

  return (
    <svg
      viewBox="0 0 100 100"
      className="size-6 shrink-0"
      aria-hidden
      focusable="false"
    >
      {theme.character === "rocket" ? (
        <>
          <path d="M42 80 C34 90 40 98 50 92 C60 98 66 90 58 80 Z" fill={detail} />
          <path d="M30 60 L12 82 L32 76 Z" fill={detail} />
          <path d="M70 60 L88 82 L68 76 Z" fill={detail} />
          <path
            d="M50 4 C65 22 72 44 72 62 L72 78 L28 78 L28 62 C28 44 35 22 50 4 Z"
            fill={body}
            stroke={ink}
            strokeWidth="3"
          />
          <circle cx="50" cy="40" r="13" fill={detail} />
          <circle cx="50" cy="40" r="6" fill={theme.bg} />
        </>
      ) : null}
      {theme.character === "robot" ? (
        <>
          <path d="M50 16 L50 7" stroke={ink} strokeWidth="4" />
          <circle cx="50" cy="5" r="4" fill={detail} />
          <rect x="18" y="40" width="7" height="20" fill={detail} />
          <rect x="75" y="40" width="7" height="20" fill={detail} />
          <rect
            x="26"
            y="14"
            width="48"
            height="70"
            rx="9"
            fill={body}
            stroke={ink}
            strokeWidth="3"
          />
          <circle cx="39" cy="44" r="6" fill={detail} />
          <circle cx="61" cy="44" r="6" fill={detail} />
          <rect x="36" y="63" width="28" height="10" rx="5" fill={ink} />
        </>
      ) : null}
      {theme.character === "cat" ? (
        <>
          <path d="M20 42 L13 9 L43 27 Z" fill={body} stroke={ink} strokeWidth="3" />
          <path d="M80 42 L87 9 L57 27 Z" fill={body} stroke={ink} strokeWidth="3" />
          <path d="M24 43 L21 23 L38 32 Z" fill={detail} />
          <path d="M76 43 L79 23 L62 32 Z" fill={detail} />
          <path
            d="M50 17 C75 17 88 35 88 56 C88 78 71 91 50 91 C29 91 12 78 12 56 C12 35 25 17 50 17 Z"
            fill={body}
            stroke={ink}
            strokeWidth="3"
          />
          <circle cx="38" cy="50" r="4" fill={ink} />
          <circle cx="62" cy="50" r="4" fill={ink} />
          <path d="M46 61 L54 61 L50 66 Z" fill={detail} />
        </>
      ) : null}
      {theme.character === "plant" ? (
        <>
          <path d="M28 67 L72 67 L64 94 L36 94 Z" fill={detail} />
          <path d="M23 61 L77 61 L77 70 L23 70 Z" fill={detail} />
          <path d="M50 54 C34 50 27 38 33 25 C46 30 52 42 50 54 Z" fill={body} />
          <path d="M50 43 C66 39 73 27 67 14 C54 19 48 31 50 43 Z" fill={body} />
          <path d="M50 31 C44 20 45 9 50 2 C55 9 56 20 50 31 Z" fill={body} />
          <circle cx="50" cy="8" r="5" fill="#fff8f0" />
        </>
      ) : null}
      {theme.character === "sun" ? (
        <>
          {Array.from({ length: 8 }).map((_, index) => {
            const angle = (index / 8) * Math.PI * 2;
            return (
              <line
                key={index}
                x1={50 + Math.cos(angle) * 31}
                y1={50 + Math.sin(angle) * 31}
                x2={50 + Math.cos(angle) * 45}
                y2={50 + Math.sin(angle) * 45}
                stroke={detail}
                strokeWidth="5"
                strokeLinecap="round"
              />
            );
          })}
          <circle cx="50" cy="50" r="30" fill={body} stroke={detail} strokeWidth="4" />
          <circle cx="40" cy="45" r="3.5" fill={ink} />
          <circle cx="60" cy="45" r="3.5" fill={ink} />
          <path
            d="M38 56 Q50 68 62 56"
            fill="none"
            stroke={ink}
            strokeWidth="4"
            strokeLinecap="round"
          />
        </>
      ) : null}
    </svg>
  );
}

export function ThemePicker({
  value,
  onChange,
  compact = false
}: {
  value: string;
  onChange: (themeId: string) => void;
  compact?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label="Carousel theme"
      className={cn(
        "grid gap-2",
        compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3"
      )}
    >
      {CAROUSEL_THEMES.map((theme) => {
        const selected = value === theme.id;
        const fontFamily =
          theme.display === "serif"
            ? "var(--font-geist-serif)"
            : "var(--font-geist-sans)";
        return (
          <button
            key={theme.id}
            type="button"
            onClick={() => onChange(theme.id)}
            aria-pressed={selected}
            title={theme.note}
            className={cn(
              "rounded-lg border bg-card p-2 text-left transition-colors hover:bg-accent/50",
              selected
                ? "border-primary ring-2 ring-ring"
                : "border-border"
            )}
          >
            <span
              className={cn(
                "relative flex h-10 items-center justify-between overflow-hidden rounded-md border px-2",
                theme.panel && "pl-7"
              )}
              style={{ background: theme.bg, borderColor: theme.rule }}
            >
              {theme.panel ? (
                <span
                  className="absolute inset-y-0 left-0 w-5"
                  style={{ background: theme.panel }}
                  aria-hidden
                />
              ) : null}
              <span
                className="relative text-base leading-none"
                style={{ color: theme.text, fontFamily }}
              >
                Aa
              </span>
              {theme.character ? (
                <CharacterGlyph theme={theme} />
              ) : (
                <span
                  className="relative size-2.5 rounded-full"
                  style={{ background: theme.accent }}
                  aria-hidden
                />
              )}
            </span>
            <span className="mt-1.5 block text-xs font-medium text-foreground">
              {theme.name}
            </span>
            <span className="mt-0.5 block text-[10px] leading-3 text-muted-foreground">
              {theme.note}
            </span>
          </button>
        );
      })}
    </div>
  );
}
