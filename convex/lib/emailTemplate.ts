// Emails use tables, inline styles and system fonts only, because that is all
// mail apps agree on. The look follows the invoice in the app.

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
};

export function emailHtml({ heading, amount, line, message, button, business }: EmailContent) {
  const font = "font-family:Helvetica,Arial,sans-serif;color:#0e0e0e";
  const row = (style: string, content: string) =>
    `<tr><td style="${font};${style}">${content}</td></tr>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(heading)}</title></head><body style="margin:0;padding:24px 12px;background:#eef0ea"><table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden">${row(
    "background:#c8f04a;padding:26px 32px",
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
          `<a href="${escape(button.url)}" style="display:inline-block;background:#0e0e0e;color:#ffffff;text-decoration:none;font-size:16px;font-weight:600;padding:14px 22px;border-radius:10px">${escape(button.label)}</a>`,
        )
      : ""
  }${row(
    "padding:28px 32px 32px;font-size:14px;color:#565a4e",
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
