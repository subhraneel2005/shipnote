export type CarouselLayout =
  | "editorial"
  | "poster"
  | "split"
  | "terminal"
  | "grid"
  | "minimal"
  | "mascot";

export type CarouselFont = "sans" | "serif" | "mono";

export type CarouselCharacter = "rocket" | "robot" | "cat" | "plant" | "sun";

export type CarouselDecor =
  | "stars"
  | "dots"
  | "squiggles"
  | "leaves"
  | "rays";

export interface CarouselTheme {
  id: string;
  name: string;
  note: string;
  layout: CarouselLayout;
  bg: string;
  text: string;
  muted: string;
  accent: string;
  accentInk: string;
  rule: string;
  panel?: string;
  panelText?: string;
  panelMuted?: string;
  display: CarouselFont;
  body: CarouselFont;
  kickerCase?: "upper" | "normal";
  showToc?: boolean;
  showGhostNumber?: boolean;
  grid?: boolean;
  character?: CarouselCharacter;
  characterSide?: "left" | "right";
  decor?: CarouselDecor;
}

export const CAROUSEL_THEMES: CarouselTheme[] = [
  {
    id: "desk",
    name: "Build Desk",
    note: "Warm charcoal, ivory, signal orange",
    layout: "editorial",
    bg: "#14120f",
    text: "#f4efe6",
    muted: "#b0a696",
    accent: "#ff6a3d",
    accentInk: "#1a0c07",
    rule: "#332d26",
    display: "serif",
    body: "sans",
    showToc: true,
    showGhostNumber: true
  },
  {
    id: "paper",
    name: "Paper",
    note: "Cream, ink, rust, serif",
    layout: "editorial",
    bg: "#f4efe4",
    text: "#1b1916",
    muted: "#5e574b",
    accent: "#b5472a",
    accentInk: "#fff8ee",
    rule: "#d8cfc1",
    display: "serif",
    body: "serif",
    showToc: true,
    showGhostNumber: false
  },
  {
    id: "terminal",
    name: "Terminal",
    note: "Black, phosphor green, mono",
    layout: "terminal",
    bg: "#060b08",
    text: "#c8ffd9",
    muted: "#7fbf92",
    accent: "#6bff9e",
    accentInk: "#04140a",
    rule: "#173524",
    display: "mono",
    body: "mono",
    kickerCase: "normal",
    showToc: false,
    showGhostNumber: false
  },
  {
    id: "blueprint",
    name: "Blueprint",
    note: "Deep blue, white, cyan grid",
    layout: "grid",
    bg: "#0b1d33",
    text: "#e8f2ff",
    muted: "#9db7d8",
    accent: "#63d8ff",
    accentInk: "#04202e",
    rule: "#1f3b5c",
    display: "sans",
    body: "sans",
    grid: true,
    showToc: true,
    showGhostNumber: false
  },
  {
    id: "magazine",
    name: "Magazine",
    note: "Off-white, black, editorial red",
    layout: "poster",
    bg: "#f7f3ea",
    text: "#111111",
    muted: "#5a554c",
    accent: "#e23b2e",
    accentInk: "#fff8f2",
    rule: "#d6cdbf",
    display: "serif",
    body: "sans",
    showToc: false,
    showGhostNumber: true
  },
  {
    id: "midnight",
    name: "Midnight",
    note: "Navy, gold, serif",
    layout: "split",
    bg: "#101827",
    text: "#f6f1e6",
    muted: "#b7ad99",
    accent: "#e8c26a",
    accentInk: "#241a08",
    rule: "#263247",
    panel: "#16243a",
    panelText: "#f6f1e6",
    panelMuted: "#b7ad99",
    display: "serif",
    body: "sans",
    showToc: true,
    showGhostNumber: true
  },
  {
    id: "signal",
    name: "Signal",
    note: "Black, white, acid yellow",
    layout: "poster",
    bg: "#0b0b0b",
    text: "#ffffff",
    muted: "#b9b9b9",
    accent: "#d7ff3f",
    accentInk: "#141600",
    rule: "#2a2a2a",
    display: "sans",
    body: "sans",
    showToc: false,
    showGhostNumber: true
  },
  {
    id: "moss",
    name: "Moss",
    note: "Dark green, cream, rust",
    layout: "editorial",
    bg: "#0f1f17",
    text: "#f0ead9",
    muted: "#a9b79f",
    accent: "#d9784a",
    accentInk: "#1f0d06",
    rule: "#24382b",
    display: "serif",
    body: "sans",
    showToc: true,
    showGhostNumber: true
  },
  {
    id: "riso",
    name: "Riso",
    note: "Warm paper, blue, fluorescent pink",
    layout: "split",
    bg: "#f4efe4",
    text: "#14161a",
    muted: "#5d5a52",
    accent: "#ff4f9a",
    accentInk: "#2a0714",
    rule: "#d8cfc1",
    panel: "#2f5bff",
    panelText: "#ffffff",
    panelMuted: "#dbe4ff",
    display: "sans",
    body: "sans",
    showToc: true,
    showGhostNumber: true
  },
  {
    id: "mono",
    name: "Mono",
    note: "White, black, hairline",
    layout: "minimal",
    bg: "#ffffff",
    text: "#111111",
    muted: "#666666",
    accent: "#111111",
    accentInk: "#ffffff",
    rule: "#dddddd",
    display: "sans",
    body: "sans",
    showToc: true,
    showGhostNumber: false
  },
  {
    id: "lilac",
    name: "Lilac",
    note: "Lavender, deep purple, magenta",
    layout: "minimal",
    bg: "#efe8ff",
    text: "#24183d",
    muted: "#6b5d84",
    accent: "#c026d3",
    accentInk: "#fff7ff",
    rule: "#d8cce8",
    display: "serif",
    body: "sans",
    showToc: true,
    showGhostNumber: true
  },
  {
    id: "sunset",
    name: "Sunset",
    note: "Plum, coral, cream",
    layout: "poster",
    bg: "#241422",
    text: "#fff3e8",
    muted: "#c9a9a0",
    accent: "#ff7a59",
    accentInk: "#2a0d06",
    rule: "#3e2738",
    display: "sans",
    body: "sans",
    showToc: false,
    showGhostNumber: true
  },
  {
    id: "rocket",
    name: "Rocket Lab",
    note: "Deep space, cream, signal orange, rocket",
    layout: "mascot",
    bg: "#0b1220",
    text: "#f8fafc",
    muted: "#94a3b8",
    accent: "#fb923c",
    accentInk: "#1a0b02",
    rule: "#22304a",
    panel: "#e2e8f0",
    display: "sans",
    body: "sans",
    character: "rocket",
    characterSide: "right",
    decor: "stars",
    showToc: false,
    showGhostNumber: false
  },
  {
    id: "robot",
    name: "Little Bot",
    note: "Mint, white, electric blue, robot",
    layout: "mascot",
    bg: "#e9f7ef",
    text: "#10251b",
    muted: "#4f6b5c",
    accent: "#2563eb",
    accentInk: "#ffffff",
    rule: "#c6e3d2",
    panel: "#ffffff",
    display: "sans",
    body: "sans",
    character: "robot",
    characterSide: "right",
    decor: "dots",
    showToc: false,
    showGhostNumber: false
  },
  {
    id: "cat",
    name: "Paper Cat",
    note: "Peach, cream, coral, cat",
    layout: "mascot",
    bg: "#fff1e6",
    text: "#3b2417",
    muted: "#7a5a48",
    accent: "#ef6c4d",
    accentInk: "#fff8f2",
    rule: "#f0d3c0",
    panel: "#ffd9c2",
    display: "serif",
    body: "sans",
    character: "cat",
    characterSide: "left",
    decor: "squiggles",
    showToc: false,
    showGhostNumber: false
  },
  {
    id: "plant",
    name: "Plant Club",
    note: "Sage, deep green, terracotta, plant",
    layout: "mascot",
    bg: "#eef3e3",
    text: "#1f2e18",
    muted: "#5f7050",
    accent: "#b45309",
    accentInk: "#fff8f0",
    rule: "#d4dfc4",
    panel: "#3f6b2f",
    display: "serif",
    body: "sans",
    character: "plant",
    characterSide: "right",
    decor: "leaves",
    showToc: false,
    showGhostNumber: false
  },
  {
    id: "sunny",
    name: "Sunny",
    note: "Marigold, cream, tangerine, sun",
    layout: "mascot",
    bg: "#ffd93d",
    text: "#231b00",
    muted: "#6b5600",
    accent: "#ff6b35",
    accentInk: "#2a0d03",
    rule: "#e8be1f",
    panel: "#fff3b0",
    display: "sans",
    body: "sans",
    character: "sun",
    characterSide: "right",
    decor: "rays",
    showToc: false,
    showGhostNumber: false
  }
];

export const DEFAULT_CAROUSEL_THEME = "desk";

export function getCarouselTheme(id?: string | null): CarouselTheme {
  return (
    CAROUSEL_THEMES.find((theme) => theme.id === id) ||
    CAROUSEL_THEMES.find((theme) => theme.id === DEFAULT_CAROUSEL_THEME)!
  );
}
