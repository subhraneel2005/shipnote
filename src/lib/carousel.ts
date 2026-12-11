import fs from "node:fs/promises";
import path from "node:path";

import {
  PDFDocument,
  StandardFonts,
  degrees,
  rgb,
  LineCapStyle,
  type PDFFont,
  type PDFPage
} from "pdf-lib";

import {
  getCarouselTheme,
  type CarouselFont,
  type CarouselTheme
} from "@/lib/carousel-themes";
import { CAROUSELS_DIR, ensureDirs } from "@/lib/paths";
import type { CarouselData } from "@/lib/types";
import { wrapText } from "@/lib/util";

const W = 1080;
const H = 1080;
const M = 84;
const PANEL = 340;
const CONTENT_TOP = 822;
const CONTENT_BOTTOM = 150;

type Color = ReturnType<typeof rgb>;

function color(hex: string): Color {
  const clean = hex.replace("#", "");
  const value = parseInt(clean, 16);
  return rgb(
    ((value >> 16) & 255) / 255,
    ((value >> 8) & 255) / 255,
    (value & 255) / 255
  );
}

function asciiSafe(input: string): string {
  return (input || "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u00a0/g, " ")
    .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, "")
    .trim();
}

interface FontPair {
  regular: PDFFont;
  bold: PDFFont;
}

interface ThemeFonts {
  display: FontPair;
  body: FontPair;
}

async function embedPair(
  doc: PDFDocument,
  kind: CarouselFont
): Promise<FontPair> {
  if (kind === "serif") {
    return {
      regular: await doc.embedFont(StandardFonts.TimesRoman),
      bold: await doc.embedFont(StandardFonts.TimesRomanBold)
    };
  }
  if (kind === "mono") {
    return {
      regular: await doc.embedFont(StandardFonts.Courier),
      bold: await doc.embedFont(StandardFonts.CourierBold)
    };
  }
  return {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold)
  };
}

function linesFor(
  text: string,
  width: number,
  font: PDFFont,
  size: number,
  maxLines: number
): string[] {
  const content = asciiSafe(text);
  if (!content) return [];
  const lines = wrapText(content, width, (line) =>
    font.widthOfTextAtSize(line, size)
  );
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  const last = kept[maxLines - 1] || "";
  kept[maxLines - 1] = `${last
    .slice(0, Math.max(8, last.length - 3))
    .trimEnd()}...`;
  return kept;
}

interface DrawLinesOptions {
  page: PDFPage;
  lines: string[];
  x: number;
  y: number;
  width: number;
  size: number;
  lineHeight: number;
  font: PDFFont;
  color: Color;
  align?: "left" | "center";
}

function drawLines(options: DrawLinesOptions): number {
  let y = options.y;
  for (const line of options.lines) {
    if (line) {
      let x = options.x;
      if (options.align === "center") {
        const lineWidth = options.font.widthOfTextAtSize(line, options.size);
        x += (options.width - lineWidth) / 2;
      }
      options.page.drawText(line, {
        x,
        y,
        size: options.size,
        font: options.font,
        color: options.color
      });
    }
    y -= options.lineHeight;
  }
  return y;
}

function drawCornerMarks(page: PDFPage, theme: CarouselTheme) {
  const len = 14;
  const points: Array<[number, number]> = [
    [M, H - M],
    [W - M, H - M],
    [M, 40],
    [W - M, 40]
  ];
  for (const [x, y] of points) {
    page.drawRectangle({
      x: x - len / 2,
      y,
      width: len,
      height: 0.8,
      color: color(theme.rule)
    });
    page.drawRectangle({
      x,
      y: y - len / 2,
      width: 0.8,
      height: len,
      color: color(theme.rule)
    });
  }
}

function drawDecor(page: PDFPage, theme: CarouselTheme) {
  if (!theme.decor) return;

  if (theme.decor === "dots") {
    for (let x = 52; x < W - 40; x += 72) {
      for (let y = 52; y < H - 40; y += 72) {
        page.drawCircle({
          x,
          y,
          size: 2,
          color: color(theme.text),
          opacity: 0.12
        });
      }
    }
    return;
  }

  if (theme.decor === "stars") {
    const stars: Array<[number, number, number]> = [
      [92, 944, 1.2],
      [248, 812, 0.8],
      [932, 902, 1],
      [1004, 636, 0.7],
      [60, 620, 0.6],
      [1020, 470, 0.55],
      [428, 904, 0.55],
      [880, 704, 0.75],
      [112, 312, 0.8],
      [972, 330, 0.55]
    ];
    for (const [x, y, scale] of stars) {
      page.drawSvgPath(
        "M 0 -6 L 1.8 -1.8 L 6 0 L 1.8 1.8 L 0 6 L -1.8 1.8 L -6 0 L -1.8 -1.8 Z",
        {
          x,
          y,
          scale,
          color: color(theme.text),
          opacity: 0.42
        }
      );
    }
    return;
  }

  if (theme.decor === "squiggles") {
    const lines = [
      { d: "M 0 0 q 28 -22 56 0 t 56 0", x: 40, y: 210, opacity: 0.3 },
      { d: "M 0 0 q 28 -22 56 0 t 56 0", x: 786, y: 210, opacity: 0.25 },
      { d: "M 0 0 q 28 -22 56 0 t 56 0", x: 842, y: H - 96, opacity: 0.3 },
      { d: "M 0 0 q 28 -22 56 0 t 56 0", x: 56, y: H - 96, opacity: 0.22 }
    ];
    for (const line of lines) {
      page.drawSvgPath(line.d, {
        x: line.x,
        y: line.y,
        borderColor: color(theme.accent),
        borderWidth: 3,
        opacity: line.opacity
      });
    }
    return;
  }

  if (theme.decor === "leaves") {
    const leaves: Array<[number, number, number, number]> = [
      [54, 930, 1.1, -20],
      [948, 948, 0.9, 30],
      [90, 360, 0.8, 20],
      [982, 512, 1, -35],
      [742, 1014, 0.65, 15]
    ];
    for (const [x, y, scale, rotate] of leaves) {
      page.drawSvgPath("M 0 18 C -18 4 -18 -14 0 -22 C 18 -14 18 4 0 18 Z", {
        x,
        y,
        scale,
        rotate: degrees(rotate),
        color: color(theme.panel || theme.accent),
        opacity: 0.18
      });
    }
    return;
  }

  if (theme.decor === "rays") {
    for (let i = 0; i < 9; i += 1) {
      const angle = (i / 8) * Math.PI;
      page.drawLine({
        start: { x: W - 30, y: 30 },
        end: {
          x: W - 30 - Math.cos(angle) * 1500,
          y: 30 + Math.sin(angle) * 1500
        },
        thickness: 10,
        color: color(theme.accent),
        opacity: 0.12
      });
    }
  }
}

function drawCharacter(
  page: PDFPage,
  theme: CarouselTheme,
  x: number,
  y: number,
  size: number
) {
  const character = theme.character;
  if (!character) return;

  const s = size / 100;
  const body = color(theme.panel || theme.text);
  const detail = color(theme.accent);
  const ink = color(theme.text);
  const bg = color(theme.bg);
  const surface = color(theme.panelText || "#fff8f0");

  const path = (
    d: string,
    options: {
      color?: Color;
      borderColor?: Color;
      borderWidth?: number;
      opacity?: number;
    } = {}
  ) =>
    page.drawSvgPath(d, {
      x,
      y,
      scale: s,
      ...options,
      borderWidth: options.borderWidth ? options.borderWidth * s : undefined
    });

  const dot = (
    cx: number,
    cy: number,
    r: number,
    fill: Color,
    opacity?: number
  ) =>
    page.drawCircle({
      x: x + cx * s,
      y: y - cy * s,
      size: r * s,
      color: fill,
      opacity
    });

  const stroke = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    width = 2,
    opacity = 1
  ) =>
    page.drawLine({
      start: { x: x + x1 * s, y: y - y1 * s },
      end: { x: x + x2 * s, y: y - y2 * s },
      thickness: width * s,
      color: ink,
      opacity
    });

  if (character === "rocket") {
    path("M 42 80 C 34 90 40 98 50 92 C 60 98 66 90 58 80 Z", {
      color: detail
    });
    path("M 30 60 L 12 82 L 32 76 Z", { color: detail });
    path("M 70 60 L 88 82 L 68 76 Z", { color: detail });
    path(
      "M 50 4 C 65 22 72 44 72 62 L 72 78 L 28 78 L 28 62 C 28 44 35 22 50 4 Z",
      { color: body, borderColor: ink, borderWidth: 2 }
    );
    dot(50, 40, 13, detail);
    dot(50, 40, 6.5, bg);
    path("M 38 78 L 50 88 L 62 78 Z", { color: detail });
    return;
  }

  if (character === "robot") {
    stroke(50, 17, 50, 7, 3);
    dot(50, 5, 4, detail);
    dot(21, 50, 4.5, detail);
    dot(79, 50, 4.5, detail);
    path(
      "M 26 22 Q 26 14 34 14 L 66 14 Q 74 14 74 22 L 74 76 Q 74 84 66 84 L 34 84 Q 26 84 26 76 Z",
      { color: body, borderColor: ink, borderWidth: 2 }
    );
    dot(39, 44, 6, detail);
    dot(61, 44, 6, detail);
    path(
      "M 40 63 L 60 63 Q 65 63 65 68 Q 65 73 60 73 L 40 73 Q 35 73 35 68 Q 35 63 40 63 Z",
      { color: ink }
    );
    dot(27, 58, 4, detail, 0.35);
    dot(73, 58, 4, detail, 0.35);
    return;
  }

  if (character === "cat") {
    path("M 20 42 L 13 9 L 43 27 Z", {
      color: body,
      borderColor: ink,
      borderWidth: 2
    });
    path("M 80 42 L 87 9 L 57 27 Z", {
      color: body,
      borderColor: ink,
      borderWidth: 2
    });
    path("M 24 43 L 21 23 L 38 32 Z", { color: detail });
    path("M 76 43 L 79 23 L 62 32 Z", { color: detail });
    path(
      "M 50 17 C 75 17 88 35 88 56 C 88 78 71 91 50 91 C 29 91 12 78 12 56 C 12 35 25 17 50 17 Z",
      { color: body, borderColor: ink, borderWidth: 2 }
    );
    dot(38, 50, 4, ink);
    dot(62, 50, 4, ink);
    path("M 46 61 L 54 61 L 50 66 Z", { color: detail });
    page.drawSvgPath("M 50 66 Q 44 71 39 67", {
      x,
      y,
      scale: s,
      borderColor: ink,
      borderWidth: 2 * s
    });
    page.drawSvgPath("M 50 66 Q 56 71 61 67", {
      x,
      y,
      scale: s,
      borderColor: ink,
      borderWidth: 2 * s
    });
    stroke(30, 62, 9, 58, 1.5, 0.8);
    stroke(30, 67, 8, 69, 1.5, 0.8);
    stroke(70, 62, 91, 58, 1.5, 0.8);
    stroke(70, 67, 92, 69, 1.5, 0.8);
    return;
  }

  if (character === "plant") {
    path("M 28 67 L 72 67 L 64 94 L 36 94 Z", { color: detail });
    path("M 23 61 L 77 61 L 77 70 L 23 70 Z", { color: detail });
    page.drawRectangle({
      x: x + 48 * s,
      y: y - 66 * s,
      width: 4 * s,
      height: 42 * s,
      color: body
    });
    path("M 50 54 C 34 50 27 38 33 25 C 46 30 52 42 50 54 Z", { color: body });
    path("M 50 43 C 66 39 73 27 67 14 C 54 19 48 31 50 43 Z", { color: body });
    path("M 50 31 C 44 20 45 9 50 2 C 55 9 56 20 50 31 Z", { color: body });
    dot(50, 8, 4, surface);
    dot(44, 12, 4.5, detail);
    dot(56, 12, 4.5, detail);
    dot(50, 2, 4.5, detail);
    dot(50, 18, 4.5, detail);
    return;
  }

  if (character === "sun") {
    for (let i = 0; i < 12; i += 1) {
      const angle = (i / 12) * Math.PI * 2;
      const inner = 31;
      const outer = i % 2 === 0 ? 46 : 41;
      page.drawLine({
        start: {
          x: x + (50 + Math.cos(angle) * inner) * s,
          y: y - (50 + Math.sin(angle) * inner) * s
        },
        end: {
          x: x + (50 + Math.cos(angle) * outer) * s,
          y: y - (50 + Math.sin(angle) * outer) * s
        },
        thickness: 4 * s,
        color: detail,
        lineCap: LineCapStyle.Round
      });
    }
    page.drawCircle({
      x: x + 50 * s,
      y: y - 50 * s,
      size: 30 * s,
      color: body,
      borderColor: detail,
      borderWidth: 3 * s
    });
    dot(40, 45, 3.5, ink);
    dot(60, 45, 3.5, ink);
    page.drawSvgPath("M 38 56 Q 50 68 62 56", {
      x,
      y,
      scale: s,
      borderColor: ink,
      borderWidth: 3 * s
    });
    dot(31, 58, 4, detail, 0.45);
    dot(69, 58, 4, detail, 0.45);
  }
}

function drawBackground(
  page: PDFPage,
  theme: CarouselTheme,
  fonts: ThemeFonts
) {
  page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: color(theme.bg) });

  drawDecor(page, theme);

  if (theme.grid) {
    for (let x = M; x <= W - M; x += 72) {
      page.drawRectangle({
        x,
        y: M,
        width: 0.6,
        height: H - 2 * M,
        color: color(theme.rule),
        opacity: 0.55
      });
    }
    for (let y = M; y <= H - M; y += 72) {
      page.drawRectangle({
        x: M,
        y,
        width: W - 2 * M,
        height: 0.6,
        color: color(theme.rule),
        opacity: 0.55
      });
    }
    drawCornerMarks(page, theme);
  }

  if (theme.layout === "split") {
    page.drawRectangle({
      x: 0,
      y: 0,
      width: PANEL,
      height: H,
      color: color(theme.panel || theme.accent)
    });
    page.drawRectangle({
      x: PANEL,
      y: 0,
      width: 1,
      height: H,
      color: color(theme.rule)
    });
  }

  if (theme.layout === "terminal") {
    page.drawRectangle({
      x: 0,
      y: H - 58,
      width: W,
      height: 58,
      color: color(theme.rule)
    });
    for (let i = 0; i < 3; i += 1) {
      page.drawCircle({
        x: 26 + i * 18,
        y: H - 29,
        size: 5,
        color: color(theme.accent),
        opacity: 0.7
      });
    }
    page.drawText("~/shipnote", {
      x: 92,
      y: H - 35,
      size: 12,
      font: fonts.body.bold,
      color: color(theme.accent)
    });
  }

  if (theme.layout === "poster") {
    page.drawCircle({
      x: W - 40,
      y: 40,
      size: 210,
      color: color(theme.accent),
      opacity: 0.07
    });
  }
}

interface KickerOptions {
  align?: "left" | "center";
  width?: number;
  color?: string;
  size?: number;
}

function drawKicker(
  page: PDFPage,
  theme: CarouselTheme,
  fonts: ThemeFonts,
  text: string,
  x: number,
  y: number,
  options: KickerOptions = {}
) {
  const size = options.size ?? 13;
  const value =
    theme.kickerCase === "normal" ? text : text.toUpperCase();
  const font = fonts.display.bold;
  let drawX = x;
  if (options.align === "center") {
    const width = options.width ?? W - 2 * M;
    drawX = x + (width - font.widthOfTextAtSize(asciiSafe(value), size)) / 2;
  }
  page.drawText(asciiSafe(value), {
    x: drawX,
    y,
    size,
    font,
    color: color(options.color || theme.accent)
  });
}

function drawCounter(
  page: PDFPage,
  theme: CarouselTheme,
  fonts: ThemeFonts,
  index: number,
  total: number,
  x = M,
  y = H - M - 24
) {
  page.drawText(
    `${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`,
    {
      x,
      y,
      size: 13,
      font: fonts.display.bold,
      color: color(theme.accent)
    }
  );
  page.drawRectangle({
    x,
    y: y - 24,
    width: 64,
    height: 4,
    color: color(theme.accent)
  });
}

function drawToc(
  page: PDFPage,
  theme: CarouselTheme,
  fonts: ThemeFonts,
  slides: CarouselData["slides"],
  x: number,
  y: number,
  width: number
) {
  page.drawText(theme.kickerCase === "normal" ? "in this deck" : "IN THIS DECK", {
    x,
    y,
    size: 10,
    font: fonts.display.bold,
    color: color(theme.muted)
  });

  let itemY = y - 32;
  slides.slice(0, 3).forEach((slide, index) => {
    const heading =
      linesFor(slide.heading, width - 44, fonts.body.regular, 15, 1)[0] || "";
    page.drawText(String(index + 1).padStart(2, "0"), {
      x,
      y: itemY,
      size: 12,
      font: fonts.display.bold,
      color: color(theme.accent)
    });
    page.drawText(heading, {
      x: x + 40,
      y: itemY,
      size: 15,
      font: fonts.body.regular,
      color: color(theme.text)
    });
    itemY -= 28;
  });
}

function drawCoverFooter(
  page: PDFPage,
  theme: CarouselTheme,
  fonts: ThemeFonts,
  author: string,
  date: string,
  x = M,
  width = W - 2 * M
) {
  page.drawRectangle({
    x,
    y: 132,
    width,
    height: 1,
    color: color(theme.rule)
  });
  page.drawText(asciiSafe(author || "Built in public"), {
    x,
    y: 96,
    size: 18,
    font: fonts.display.bold,
    color: color(theme.text)
  });
  page.drawText(date, {
    x: x + width - 120,
    y: 96,
    size: 14,
    font: fonts.body.regular,
    color: color(theme.muted)
  });
  page.drawText("SWIPE  >", {
    x: x + width - 86,
    y: 158,
    size: 12,
    font: fonts.display.bold,
    color: color(theme.accent)
  });
}

function drawSimpleFooter(
  page: PDFPage,
  theme: CarouselTheme,
  fonts: ThemeFonts,
  author: string,
  x = M,
  width = W - 2 * M
) {
  page.drawRectangle({
    x,
    y: 132,
    width,
    height: 1,
    color: color(theme.rule)
  });
  page.drawText(asciiSafe(author || "Built in public"), {
    x,
    y: 96,
    size: 18,
    font: fonts.display.bold,
    color: color(theme.text)
  });
  page.drawText("Thanks for reading.", {
    x,
    y: 68,
    size: 12,
    font: fonts.body.regular,
    color: color(theme.muted)
  });
}

function drawSlideFooter(
  page: PDFPage,
  theme: CarouselTheme,
  fonts: ThemeFonts,
  index: number,
  total: number,
  author: string,
  x = M,
  width = W - 2 * M
) {
  page.drawRectangle({
    x,
    y: 132,
    width,
    height: 1,
    color: color(theme.rule)
  });
  for (let i = 0; i < total; i += 1) {
    page.drawCircle({
      x: x + i * 16,
      y: 72,
      size: 3.5,
      color: color(i === index ? theme.accent : theme.muted),
      opacity: i === index ? 1 : 0.45
    });
  }
  if (author) {
    page.drawText(asciiSafe(author), {
      x: x + width - 200,
      y: 64,
      size: 12,
      font: fonts.body.regular,
      color: color(theme.muted)
    });
  }
}

interface ContentBlockOptions {
  page: PDFPage;
  theme: CarouselTheme;
  fonts: ThemeFonts;
  heading: string;
  body: string;
  x: number;
  width: number;
  top: number;
  bottom: number;
  align: "left" | "center";
  headingSize: number;
  headingLine: number;
  bodySize: number;
  bodyLine: number;
  ghost?: boolean;
  index?: number;
  ruleWidth?: number;
}

function drawContentBlock(options: ContentBlockOptions) {
  const headingLines = linesFor(
    options.heading,
    options.width,
    options.fonts.display.bold,
    options.headingSize,
    3
  );
  const bodyLines = linesFor(
    options.body,
    options.width,
    options.fonts.body.regular,
    options.bodySize,
    9
  );
  const blockHeight =
    headingLines.length * options.headingLine +
    56 +
    bodyLines.length * options.bodyLine;
  const blockBottom =
    options.bottom +
    Math.max(0, (options.top - options.bottom - blockHeight) / 2);
  let y = blockBottom + blockHeight;

  if (options.ghost && options.index !== undefined) {
    options.page.drawText(String(options.index + 1).padStart(2, "0"), {
      x: options.x + options.width - 150,
      y: 168,
      size: 120,
      font: options.fonts.display.bold,
      color: color(options.theme.text),
      opacity: 0.055
    });
  }

  y = drawLines({
    page: options.page,
    lines: headingLines,
    x: options.x,
    y,
    width: options.width,
    size: options.headingSize,
    lineHeight: options.headingLine,
    font: options.fonts.display.bold,
    color: color(options.theme.text),
    align: options.align
  });

  const ruleWidth = options.ruleWidth ?? 90;
  const ruleX =
    options.align === "center"
      ? options.x + (options.width - ruleWidth) / 2
      : options.x;
  options.page.drawRectangle({
    x: ruleX,
    y: y - 18,
    width: ruleWidth,
    height: 5,
    color: color(options.theme.accent)
  });

  drawLines({
    page: options.page,
    lines: bodyLines,
    x: options.x,
    y: y - 56,
    width: options.width,
    size: options.bodySize,
    lineHeight: options.bodyLine,
    font: options.fonts.body.regular,
    color: color(options.theme.muted),
    align: options.align
  });
}

function drawCover(
  page: PDFPage,
  theme: CarouselTheme,
  fonts: ThemeFonts,
  carousel: CarouselData,
  slides: CarouselData["slides"],
  author: string,
  date: string
) {
  const title = asciiSafe(carousel.title || "What I built today");
  const subtitle = asciiSafe(carousel.subtitle || "");
  const contentWidth = W - 2 * M;

  switch (theme.layout) {
    case "poster": {
      drawKicker(page, theme, fonts, "BUILT IN PUBLIC", M, H - M - 46, {
        align: "center",
        width: contentWidth
      });
      const titleLines = linesFor(
        title,
        contentWidth - 80,
        fonts.display.bold,
        78,
        3
      );
      let y = drawLines({
        page,
        lines: titleLines,
        x: M + 40,
        y: 700,
        width: contentWidth - 80,
        size: 78,
        lineHeight: 90,
        font: fonts.display.bold,
        color: color(theme.text),
        align: "center"
      });
      if (subtitle) {
        const subtitleLines = linesFor(
          subtitle,
          contentWidth - 120,
          fonts.body.regular,
          30,
          3
        );
        y = drawLines({
          page,
          lines: subtitleLines,
          x: M + 60,
          y: y - 16,
          width: contentWidth - 120,
          size: 30,
          lineHeight: 40,
          font: fonts.body.regular,
          color: color(theme.muted),
          align: "center"
        });
      }
      page.drawRectangle({
        x: (W - 120) / 2,
        y: y - 34,
        width: 120,
        height: 6,
        color: color(theme.accent)
      });
      drawCoverFooter(page, theme, fonts, author, date);
      break;
    }

    case "split": {
      const panelText = theme.panelText || theme.text;
      const panelMuted = theme.panelMuted || theme.muted;
      page.drawText("01", {
        x: 40,
        y: 740,
        size: 100,
        font: fonts.display.bold,
        color: color(panelText)
      });
      drawKicker(page, theme, fonts, "BUILT IN PUBLIC", 40, H - M - 46, {
        color: panelMuted
      });
      page.drawRectangle({
        x: 40,
        y: 300,
        width: 60,
        height: 4,
        color: color(theme.accent)
      });
      page.drawText(theme.kickerCase === "normal" ? "swipe" : "SWIPE", {
        x: 40,
        y: 260,
        size: 12,
        font: fonts.display.bold,
        color: color(panelMuted)
      });

      const x = PANEL + M;
      const width = W - x - M;
      drawKicker(page, theme, fonts, "A BUILD LOG", x, H - M - 46);
      const titleLines = linesFor(title, width, fonts.display.bold, 54, 3);
      let y = drawLines({
        page,
        lines: titleLines,
        x,
        y: 760,
        width,
        size: 54,
        lineHeight: 64,
        font: fonts.display.bold,
        color: color(theme.text)
      });
      if (subtitle) {
        const subtitleLines = linesFor(
          subtitle,
          width,
          fonts.body.regular,
          24,
          2
        );
        drawLines({
          page,
          lines: subtitleLines,
          x,
          y: y - 14,
          width,
          size: 24,
          lineHeight: 32,
          font: fonts.body.regular,
          color: color(theme.muted)
        });
      }
      if (theme.showToc !== false) {
        drawToc(page, theme, fonts, slides, x, 338, width);
      }
      drawCoverFooter(page, theme, fonts, author, date, x, width);
      break;
    }

    case "terminal": {
      drawKicker(page, theme, fonts, "deck / cover", M, H - 110, {
        size: 13
      });
      const titleLines = linesFor(
        title,
        contentWidth,
        fonts.display.bold,
        58,
        3
      );
      let y = drawLines({
        page,
        lines: titleLines,
        x: M,
        y: 800,
        width: contentWidth,
        size: 58,
        lineHeight: 68,
        font: fonts.display.bold,
        color: color(theme.text)
      });
      if (subtitle) {
        const subtitleLines = linesFor(
          subtitle,
          contentWidth,
          fonts.body.regular,
          24,
          2
        );
        y = drawLines({
          page,
          lines: subtitleLines,
          x: M,
          y: y - 14,
          width: contentWidth,
          size: 24,
          lineHeight: 32,
          font: fonts.body.regular,
          color: color(theme.muted)
        });
      }

      page.drawText("> contents", {
        x: M,
        y: 330,
        size: 12,
        font: fonts.body.regular,
        color: color(theme.muted)
      });
      slides.slice(0, 3).forEach((slide, index) => {
        page.drawText(
          `  ${index + 1}. ${linesFor(slide.heading, contentWidth - 60, fonts.body.regular, 12, 1)[0] || ""}`,
          {
            x: M,
            y: 302 - index * 24,
            size: 12,
            font: fonts.body.regular,
            color: color(theme.text)
          }
        );
      });
      page.drawText("> swipe", {
        x: M,
        y: 204,
        size: 14,
        font: fonts.body.bold,
        color: color(theme.accent)
      });
      drawCoverFooter(page, theme, fonts, author, date);
      break;
    }

    case "grid": {
      drawKicker(page, theme, fonts, "blueprint / cover", M, H - M - 46);
      const titleLines = linesFor(
        title,
        contentWidth,
        fonts.display.bold,
        58,
        3
      );
      let y = drawLines({
        page,
        lines: titleLines,
        x: M,
        y: 740,
        width: contentWidth,
        size: 58,
        lineHeight: 68,
        font: fonts.display.bold,
        color: color(theme.text)
      });
      if (subtitle) {
        const subtitleLines = linesFor(
          subtitle,
          contentWidth,
          fonts.body.regular,
          24,
          2
        );
        y = drawLines({
          page,
          lines: subtitleLines,
          x: M,
          y: y - 14,
          width: contentWidth,
          size: 24,
          lineHeight: 32,
          font: fonts.body.regular,
          color: color(theme.muted)
        });
      }
      if (theme.showToc !== false) {
        const boxTop = 380;
        const boxHeight = 190;
        page.drawRectangle({
          x: M,
          y: boxTop - boxHeight,
          width: contentWidth,
          height: boxHeight,
          borderColor: color(theme.rule),
          borderWidth: 1
        });
        drawToc(
          page,
          theme,
          fonts,
          slides,
          M + 22,
          boxTop - 28,
          contentWidth - 44
        );
      }
      drawCoverFooter(page, theme, fonts, author, date);
      break;
    }

    case "minimal": {
      drawKicker(page, theme, fonts, "built in public", M, H - M - 46);
      const titleLines = linesFor(
        title,
        contentWidth,
        fonts.display.bold,
        72,
        3
      );
      let y = drawLines({
        page,
        lines: titleLines,
        x: M,
        y: 720,
        width: contentWidth,
        size: 72,
        lineHeight: 82,
        font: fonts.display.bold,
        color: color(theme.text)
      });
      if (subtitle) {
        const subtitleLines = linesFor(
          subtitle,
          contentWidth,
          fonts.body.regular,
          28,
          3
        );
        y = drawLines({
          page,
          lines: subtitleLines,
          x: M,
          y: y - 20,
          width: contentWidth,
          size: 28,
          lineHeight: 36,
          font: fonts.body.regular,
          color: color(theme.muted)
        });
      }
      page.drawRectangle({
        x: M,
        y: y - 44,
        width: 90,
        height: 4,
        color: color(theme.accent)
      });
      if (theme.showToc !== false) {
        drawToc(page, theme, fonts, slides, M, 338, contentWidth);
      }
      drawCoverFooter(page, theme, fonts, author, date);
      break;
    }

    case "mascot": {
      const side = theme.characterSide || "right";
      const charSize = 300;
      const charX = side === "right" ? W - M - charSize : M;
      drawCharacter(page, theme, charX, 690, charSize);

      const x = side === "right" ? M : M + charSize + 40;
      const width = W - 2 * M - charSize - 40;
      drawKicker(page, theme, fonts, "BUILT IN PUBLIC", x, H - M - 46);

      const titleLines = linesFor(title, width, fonts.display.bold, 60, 4);
      let y = drawLines({
        page,
        lines: titleLines,
        x,
        y: 730,
        width,
        size: 60,
        lineHeight: 70,
        font: fonts.display.bold,
        color: color(theme.text)
      });
      if (subtitle) {
        const subtitleLines = linesFor(
          subtitle,
          width,
          fonts.body.regular,
          26,
          3
        );
        y = drawLines({
          page,
          lines: subtitleLines,
          x,
          y: y - 14,
          width,
          size: 26,
          lineHeight: 34,
          font: fonts.body.regular,
          color: color(theme.muted)
        });
      }
      page.drawRectangle({
        x,
        y: y - 38,
        width: 90,
        height: 5,
        color: color(theme.accent)
      });
      if (theme.showToc !== false && slides.length > 1) {
        drawToc(page, theme, fonts, slides, x, 338, width);
      }
      drawCoverFooter(page, theme, fonts, author, date);
      break;
    }

    default: {
      drawKicker(page, theme, fonts, "BUILT IN PUBLIC", M, H - M - 46);
      const titleLines = linesFor(
        title,
        contentWidth,
        fonts.display.bold,
        60,
        3
      );
      let y = drawLines({
        page,
        lines: titleLines,
        x: M,
        y: 760,
        width: contentWidth,
        size: 60,
        lineHeight: 70,
        font: fonts.display.bold,
        color: color(theme.text)
      });
      if (subtitle) {
        const subtitleLines = linesFor(
          subtitle,
          contentWidth,
          fonts.body.regular,
          26,
          2
        );
        y = drawLines({
          page,
          lines: subtitleLines,
          x: M,
          y: y - 14,
          width: contentWidth,
          size: 26,
          lineHeight: 34,
          font: fonts.body.regular,
          color: color(theme.muted)
        });
      }
      if (theme.showToc !== false) {
        drawToc(page, theme, fonts, slides, M, 338, contentWidth);
      }
      drawCoverFooter(page, theme, fonts, author, date);
      break;
    }
  }
}

function drawSlide(
  page: PDFPage,
  theme: CarouselTheme,
  fonts: ThemeFonts,
  slide: CarouselData["slides"][number],
  index: number,
  total: number,
  author: string
) {
  const heading = slide.heading || `Point ${index + 1}`;
  const body = slide.body || "";

  switch (theme.layout) {
    case "poster": {
      drawCounter(page, theme, fonts, index, total);
      drawContentBlock({
        page,
        theme,
        fonts,
        heading,
        body,
        x: M + 40,
        width: W - 2 * M - 80,
        top: 800,
        bottom: CONTENT_BOTTOM,
        align: "center",
        headingSize: 60,
        headingLine: 72,
        bodySize: 32,
        bodyLine: 44,
        ghost: theme.showGhostNumber !== false,
        index,
        ruleWidth: 120
      });
      drawSlideFooter(page, theme, fonts, index, total, author);
      break;
    }

    case "split": {
      const panelText = theme.panelText || theme.text;
      const panelMuted = theme.panelMuted || theme.muted;
      page.drawText(String(index + 1).padStart(2, "0"), {
        x: 40,
        y: 740,
        size: 140,
        font: fonts.display.bold,
        color: color(panelText)
      });
      drawKicker(page, theme, fonts, "slide", 40, 300, {
        color: panelMuted,
        size: 12
      });
      const x = PANEL + M;
      const width = W - x - M;
      drawCounter(page, theme, fonts, index, total, x);
      drawContentBlock({
        page,
        theme,
        fonts,
        heading,
        body,
        x,
        width,
        top: 780,
        bottom: CONTENT_BOTTOM,
        align: "left",
        headingSize: 50,
        headingLine: 62,
        bodySize: 34,
        bodyLine: 46,
        ghost: false
      });
      drawSlideFooter(page, theme, fonts, index, total, author, x, width);
      break;
    }

    case "terminal": {
      drawKicker(
        page,
        theme,
        fonts,
        `> ${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`,
        M,
        H - 110,
        { size: 13 }
      );
      drawContentBlock({
        page,
        theme,
        fonts,
        heading,
        body,
        x: M,
        width: W - 2 * M,
        top: 800,
        bottom: CONTENT_BOTTOM,
        align: "left",
        headingSize: 46,
        headingLine: 58,
        bodySize: 26,
        bodyLine: 38,
        ghost: false
      });
      drawSlideFooter(page, theme, fonts, index, total, author);
      break;
    }

    case "grid": {
      drawCounter(page, theme, fonts, index, total);
      drawContentBlock({
        page,
        theme,
        fonts,
        heading,
        body,
        x: M,
        width: W - 2 * M,
        top: 800,
        bottom: CONTENT_BOTTOM,
        align: "left",
        headingSize: 52,
        headingLine: 64,
        bodySize: 32,
        bodyLine: 44,
        ghost: false
      });
      drawSlideFooter(page, theme, fonts, index, total, author);
      break;
    }

    case "minimal": {
      drawCounter(page, theme, fonts, index, total);
      drawContentBlock({
        page,
        theme,
        fonts,
        heading,
        body,
        x: M,
        width: W - 2 * M,
        top: 780,
        bottom: CONTENT_BOTTOM,
        align: "left",
        headingSize: 50,
        headingLine: 62,
        bodySize: 34,
        bodyLine: 48,
        ghost: theme.showGhostNumber !== false,
        index
      });
      drawSlideFooter(page, theme, fonts, index, total, author);
      break;
    }

    case "mascot": {
      drawCounter(page, theme, fonts, index, total);
      const charSize = 104;
      drawCharacter(page, theme, W - M - charSize, H - M - 2, charSize);
      drawContentBlock({
        page,
        theme,
        fonts,
        heading,
        body,
        x: M,
        width: W - 2 * M,
        top: 800,
        bottom: CONTENT_BOTTOM,
        align: "left",
        headingSize: 54,
        headingLine: 66,
        bodySize: 34,
        bodyLine: 46,
        ghost: false
      });
      drawSlideFooter(page, theme, fonts, index, total, author);
      break;
    }

    default: {
      drawCounter(page, theme, fonts, index, total);
      drawContentBlock({
        page,
        theme,
        fonts,
        heading,
        body,
        x: M,
        width: W - 2 * M,
        top: CONTENT_TOP,
        bottom: CONTENT_BOTTOM,
        align: "left",
        headingSize: 56,
        headingLine: 68,
        bodySize: 36,
        bodyLine: 50,
        ghost: theme.showGhostNumber !== false,
        index
      });
      drawSlideFooter(page, theme, fonts, index, total, author);
      break;
    }
  }
}

function drawClosing(
  page: PDFPage,
  theme: CarouselTheme,
  fonts: ThemeFonts,
  cta: string,
  author: string
) {
  const content = asciiSafe(
    cta ||
      "If this was useful, follow along. I share what I build and what breaks."
  );
  const contentWidth = W - 2 * M;

  switch (theme.layout) {
    case "poster": {
      drawKicker(page, theme, fonts, "THANKS FOR READING", M, H - M - 46, {
        align: "center",
        width: contentWidth
      });
      const lines = linesFor(content, contentWidth - 80, fonts.display.bold, 60, 4);
      const height = lines.length * 72;
      const startY =
        CONTENT_BOTTOM +
        Math.max(0, (CONTENT_TOP - CONTENT_BOTTOM - height) / 2) +
        height;
      drawLines({
        page,
        lines,
        x: M + 40,
        y: startY,
        width: contentWidth - 80,
        size: 60,
        lineHeight: 72,
        font: fonts.display.bold,
        color: color(theme.text),
        align: "center"
      });
      page.drawRectangle({
        x: (W - 120) / 2,
        y: startY - height - 34,
        width: 120,
        height: 6,
        color: color(theme.accent)
      });
      drawSimpleFooter(page, theme, fonts, author);
      break;
    }

    case "split": {
      const panelText = theme.panelText || theme.text;
      page.drawText("END", {
        x: 40,
        y: 740,
        size: 88,
        font: fonts.display.bold,
        color: color(panelText)
      });
      drawKicker(page, theme, fonts, "fin", 40, 300, {
        color: theme.panelMuted || theme.muted,
        size: 12
      });
      const x = PANEL + M;
      const width = W - x - M;
      const lines = linesFor(content, width, fonts.display.bold, 48, 5);
      const height = lines.length * 60;
      const startY =
        CONTENT_BOTTOM +
        Math.max(0, (CONTENT_TOP - CONTENT_BOTTOM - height) / 2) +
        height;
      drawLines({
        page,
        lines,
        x,
        y: startY,
        width,
        size: 48,
        lineHeight: 60,
        font: fonts.display.bold,
        color: color(theme.text)
      });
      drawSimpleFooter(page, theme, fonts, author, x, width);
      break;
    }

    case "terminal": {
      drawKicker(page, theme, fonts, "$ done", M, H - 110, { size: 13 });
      const lines = linesFor(content, contentWidth, fonts.display.bold, 44, 5);
      const height = lines.length * 56;
      const startY =
        CONTENT_BOTTOM +
        Math.max(0, (CONTENT_TOP - CONTENT_BOTTOM - height) / 2) +
        height;
      drawLines({
        page,
        lines,
        x: M,
        y: startY,
        width: contentWidth,
        size: 44,
        lineHeight: 56,
        font: fonts.display.bold,
        color: color(theme.text)
      });
      page.drawText("> thanks for reading", {
        x: M,
        y: 210,
        size: 13,
        font: fonts.body.regular,
        color: color(theme.accent)
      });
      drawSimpleFooter(page, theme, fonts, author);
      break;
    }

    case "grid": {
      drawKicker(page, theme, fonts, "blueprint / end", M, H - M - 46);
      const lines = linesFor(content, contentWidth, fonts.display.bold, 52, 5);
      const height = lines.length * 64;
      const startY =
        CONTENT_BOTTOM +
        Math.max(0, (CONTENT_TOP - CONTENT_BOTTOM - height) / 2) +
        height;
      drawLines({
        page,
        lines,
        x: M,
        y: startY,
        width: contentWidth,
        size: 52,
        lineHeight: 64,
        font: fonts.display.bold,
        color: color(theme.text)
      });
      page.drawRectangle({
        x: M,
        y: 180,
        width: contentWidth,
        height: 180,
        borderColor: color(theme.rule),
        borderWidth: 1
      });
      page.drawText("thanks for reading", {
        x: M + 22,
        y: 300,
        size: 14,
        font: fonts.body.regular,
        color: color(theme.muted)
      });
      page.drawText("follow for more build notes", {
        x: M + 22,
        y: 270,
        size: 14,
        font: fonts.body.regular,
        color: color(theme.muted)
      });
      drawSimpleFooter(page, theme, fonts, author);
      break;
    }

    case "minimal": {
      drawKicker(page, theme, fonts, "thanks for reading", M, H - M - 46);
      const lines = linesFor(content, contentWidth, fonts.display.bold, 60, 4);
      const height = lines.length * 72;
      const startY =
        CONTENT_BOTTOM +
        Math.max(0, (CONTENT_TOP - CONTENT_BOTTOM - height) / 2) +
        height;
      drawLines({
        page,
        lines,
        x: M,
        y: startY,
        width: contentWidth,
        size: 60,
        lineHeight: 72,
        font: fonts.display.bold,
        color: color(theme.text)
      });
      page.drawRectangle({
        x: M,
        y: startY - height - 38,
        width: 90,
        height: 4,
        color: color(theme.accent)
      });
      drawSimpleFooter(page, theme, fonts, author);
      break;
    }

    case "mascot": {
      const side = theme.characterSide || "right";
      const charSize = 200;
      const charX = side === "right" ? W - M - charSize : M;
      drawCharacter(page, theme, charX, 430, charSize);

      const x = side === "right" ? M : M + charSize + 40;
      const width = W - 2 * M - charSize - 40;
      drawKicker(page, theme, fonts, "THANKS FOR READING", x, H - M - 46);
      const lines = linesFor(content, width, fonts.display.bold, 48, 5);
      const height = lines.length * 60;
      const startY =
        CONTENT_BOTTOM +
        Math.max(0, (CONTENT_TOP - CONTENT_BOTTOM - height) / 2) +
        height;
      drawLines({
        page,
        lines,
        x,
        y: startY,
        width,
        size: 48,
        lineHeight: 60,
        font: fonts.display.bold,
        color: color(theme.text)
      });
      page.drawRectangle({
        x,
        y: startY - height - 34,
        width: 90,
        height: 5,
        color: color(theme.accent)
      });
      drawSimpleFooter(page, theme, fonts, author);
      break;
    }

    default: {
      drawKicker(page, theme, fonts, "THANKS FOR READING", M, H - M - 46);
      const lines = linesFor(content, contentWidth, fonts.display.bold, 52, 5);
      const height = lines.length * 64;
      const startY =
        CONTENT_BOTTOM +
        Math.max(0, (CONTENT_TOP - CONTENT_BOTTOM - height) / 2) +
        height;
      drawLines({
        page,
        lines,
        x: M,
        y: startY,
        width: contentWidth,
        size: 52,
        lineHeight: 64,
        font: fonts.display.bold,
        color: color(theme.text)
      });
      drawSimpleFooter(page, theme, fonts, author);
      break;
    }
  }
}

export async function generateCarouselPdf(
  carousel: CarouselData,
  options: { authorName?: string | null; date?: Date; themeId?: string | null } = {}
): Promise<Uint8Array> {
  const theme = getCarouselTheme(options.themeId);
  const doc = await PDFDocument.create();
  const fonts: ThemeFonts = {
    display: await embedPair(doc, theme.display),
    body: await embedPair(doc, theme.body)
  };
  const author = asciiSafe(options.authorName || "");
  const dateLabel = (options.date || new Date()).toLocaleDateString("en-IN", {
    year: "numeric",
    month: "short",
    day: "numeric"
  });

  const slides = (carousel.slides || []).filter(
    (slide) => slide.heading || slide.body
  );

  const cover = doc.addPage([W, H]);
  drawBackground(cover, theme, fonts);
  drawCover(cover, theme, fonts, carousel, slides, author, dateLabel);

  slides.forEach((slide, index) => {
    const page = doc.addPage([W, H]);
    drawBackground(page, theme, fonts);
    drawSlide(page, theme, fonts, slide, index, slides.length, author);
  });

  const closing = doc.addPage([W, H]);
  drawBackground(closing, theme, fonts);
  drawClosing(closing, theme, fonts, carousel.cta || "", author);

  return doc.save();
}

export async function saveCarouselPdf(
  draftId: string,
  carousel: CarouselData,
  options: { authorName?: string | null; themeId?: string | null } = {}
): Promise<string> {
  ensureDirs();
  const bytes = await generateCarouselPdf(carousel, options);
  const filePath = path.join(CAROUSELS_DIR, `${draftId}.pdf`);
  await fs.writeFile(filePath, bytes);
  return filePath;
}
