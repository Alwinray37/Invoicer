import { ConvexError, v, type Infer } from "convex/values";

// How a company's app, invoices and emails look. The website and the server
// both use this file, so every place works the colors out the same way.

export const FONTS = {
  "dm-sans": { name: "DM Sans", kind: "sans" },
  inter: { name: "Inter", kind: "sans" },
  nunito: { name: "Nunito", kind: "sans" },
  poppins: { name: "Poppins", kind: "sans" },
  barlow: { name: "Barlow", kind: "sans" },
  archivo: { name: "Archivo", kind: "sans" },
  "space-grotesk": { name: "Space Grotesk", kind: "sans" },
  newsreader: { name: "Newsreader", kind: "serif" },
  bitter: { name: "Bitter", kind: "serif" },
  // Too wide or too narrow to read in small sizes, so only for headings.
  syne: { name: "Syne", kind: "sans", headingOnly: true },
  oswald: { name: "Oswald", kind: "sans", headingOnly: true },
  bodoni: { name: "Bodoni Moda", kind: "serif", headingOnly: true },
} as const;

export type FontId = keyof typeof FONTS;

export const TEMPLATES = {
  banner: "Banner",
  classic: "Classic",
  minimal: "Minimal",
  bold: "Bold",
  sidebar: "Sidebar",
} as const;

export const lookFields = v.object({
  accent: v.string(), // the brand color
  button: v.string(), // buttons; text is a dark version of it
  paper: v.string(), // behind everything
  heading: v.string(),
  text: v.string(),
  corners: v.union(v.literal("square"), v.literal("soft"), v.literal("round")),
  template: v.union(
    v.literal("banner"),
    v.literal("classic"),
    v.literal("minimal"),
    v.literal("bold"),
    v.literal("sidebar"),
  ),
  invoice_title: v.string(), // "" means "Invoice"
  invoice_footer: v.string(),
  show_hours: v.boolean(),
  show_dates: v.boolean(),
});

export type Look = Infer<typeof lookFields>;

export const DEFAULT_LOOK: Look = {
  accent: "#c8f04a",
  button: "#0e0e0e",
  paper: "#eef0ea",
  heading: "syne",
  text: "dm-sans",
  corners: "soft",
  template: "banner",
  invoice_title: "",
  invoice_footer: "",
  show_hours: true,
  show_dates: true,
};

const isColor = (value: string) => /^#[0-9a-f]{6}$/.test(value);

export function checkLook(look: Look): Look {
  const clean = {
    ...look,
    accent: look.accent.toLowerCase(),
    button: look.button.toLowerCase(),
    paper: look.paper.toLowerCase(),
    invoice_title: look.invoice_title.trim(),
    invoice_footer: look.invoice_footer.trim(),
  };
  if (![clean.accent, clean.button, clean.paper].every(isColor)) {
    throw new ConvexError("Please enter colors like #1a73e8.");
  }
  const fonts = Object.keys(FONTS);
  const heading = fonts.includes(clean.heading);
  const text =
    fonts.includes(clean.text) && !("headingOnly" in FONTS[clean.text as FontId]);
  if (!heading || !text) throw new ConvexError("Please choose a font from the list.");
  if (clean.invoice_title.length > 30) {
    throw new ConvexError("Please use a title of up to 30 characters.");
  }
  if (clean.invoice_footer.length > 300) {
    throw new ConvexError("Please use a footer of up to 300 characters.");
  }
  return clean;
}

// ── Colors ──────────────────────────────────────────────────

export const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

const toHex = (parts: number[]) =>
  `#${parts.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}`;

/** `amount` 0 gives `a`, 1 gives `b`. */
export function mix(a: string, b: string, amount: number) {
  const to = rgb(b);
  return toHex(rgb(a).map((n, i) => n + (to[i] - n) * amount));
}

function luminance(hex: string) {
  const [r, g, b] = rgb(hex).map((n) => {
    const c = n / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast: 1 is no difference, 21 is black on white. */
export function contrast(a: string, b: string) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** Moves `color` towards `to` in small steps until `done` says it will do. */
function until(color: string, to: string, done: (color: string) => boolean) {
  for (let step = 0; step <= 50; step++) {
    const next = mix(color, to, step / 50);
    if (done(next)) return next;
  }
  return to;
}

/**
 * Every color on screen, worked out from the three the user picked. Whatever
 * they pick, text stays readable: 4.5 is the WCAG minimum for body text.
 */
export function palette({ accent, button, paper: picked }: Pick<Look, "accent" | "button" | "paper">) {
  const white = "#ffffff";
  const paper = until(picked, white, (c) => luminance(c) >= 0.72);
  const ink = until(button, "#000000", (c) => contrast(c, white) >= 14);
  const soft = mix(paper, ink, 0.05);
  // One of black and white always reaches 4.5.
  const on = (background: string) =>
    [ink, white].find((text) => contrast(text, background) >= 4.5) ?? "#000000";
  const onAccent = on(accent);
  return {
    ink,
    paper,
    soft,
    accent,
    button,
    onAccent,
    // Text on a button that sits on the accent color.
    onAccentButton: onAccent === white ? ink : white,
    onButton: on(button),
    // The accent, dark enough to be text or a thin line on white.
    accentInk: until(accent, "#000000", (c) => contrast(c, white) >= 4.6),
    muted: until(mix(ink, paper, 0.36), ink, (c) => contrast(c, soft) >= 5),
    border: mix(paper, ink, 0.1),
    field: mix(paper, ink, 0.25),
    wait: mix(paper, ink, 0.44),
    // "Ready to bill" sits beside ink and white in the money bars.
    ready: until(accent, white, (c) => contrast(c, ink) >= 2.6),
  };
}
