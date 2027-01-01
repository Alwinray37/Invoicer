// Emails use tables, inline styles and system fonts only, because that is all
// mail apps agree on. The look follows the invoice in the app.

import { palette, type Look } from "./look";

const escape = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export type EmailContent = {
  heading: string; // "Invoice 1042"
  amount: string; // "$1,900.00", or "" to leave it out
  line: string; // "Due January 12, 2027"
  message: string;
  button: { label: string; url: string } | null;
  business: string;
  look: Pick<Look, "accent" | "button" | "paper" | "corners"> & { logo_url: string };
};

const ROUND = { square: [0, 2], soft: [12, 10], round: [20, 24] };

export function emailHtml({
  heading,
  amount,
  line,
  message,
  button,
  business,
  look,
}: EmailContent) {
  const color = palette(look);
  const [card, pill] = ROUND[look.corners];
  const font = `font-family:Helvetica,Arial,sans-serif;color:${color.ink}`;
  const row = (style: string, content: string) =>
    `<tr><td style="${font};${style}">${content}</td></tr>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(heading)}</title></head><body style="margin:0;padding:24px 12px;background:${color.paper}"><table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;margin:0 auto;background:#ffffff;border-radius:${card}px;overflow:hidden">${
    look.logo_url
      ? row(
          "padding:22px 32px",
          `<img src="${escape(look.logo_url)}" alt="${escape(business)}" height="40" style="display:block;height:40px;width:auto;max-width:240px">`,
        )
      : ""
  }${row(
    `background:${color.accent};color:${color.onAccent};padding:26px 32px`,
    `<div style="font-size:20px;font-weight:700">${escape(heading)}</div>${
      amount
        ? `<div style="font-size:36px;font-weight:700;line-height:1.3">${escape(amount)}</div>`
        : ""
    }${line ? `<div style="font-size:15px">${escape(line)}</div>` : ""}`,
  )}${row(
    "padding:28px 32px 0;font-size:16px;line-height:1.55",
    escape(message.trim()).replace(/\r?\n/g, "<br>"),
  )}${
    button
      ? row(
          "padding:26px 32px 0",
          `<a href="${escape(button.url)}" style="display:inline-block;background:${color.button};color:${color.onButton};text-decoration:none;font-size:16px;font-weight:600;padding:14px 22px;border-radius:${pill}px">${escape(button.label)}</a>`,
        )
      : ""
  }${row(
    `padding:28px 32px 32px;font-size:14px;color:${color.muted}`,
    business ? `Sent by ${escape(business)} with Invoicer` : "Sent with Invoicer",
  )}</table></body></html>`;
}

export function emailText({ heading, amount, line, message, button }: EmailContent) {
  return [
    message.trim(),
    [heading, amount, line].filter(Boolean).join("\n"),
    button && `${button.label}: ${button.url}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** `"Harbor Studio" <invoices@example.com>`, with nothing that could add a header. */
export function fromHeader(business: string, emailFrom: string) {
  const address = emailFrom.match(/<([^<>]+)>/)?.[1] ?? emailFrom.trim();
  const name =
    business
      .replace(/[^\p{L}\p{N} .,&'-]/gu, "")
      .trim()
      .slice(0, 80) || "Invoicer";
  return `"${name}" <${address}>`;
}
