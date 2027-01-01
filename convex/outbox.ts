import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { env, internalMutation, type MutationCtx } from "./_generated/server";
import { requireInvoice, requireOwner } from "./lib/access";
import { record } from "./lib/activity";
import { checkText, sum, MAX_LINE } from "./lib/billing";
import { isOpen } from "./lib/book";
import { canSendEmail } from "./lib/canSendEmail";
import { loadLook, loadSettings } from "./lib/defaults";
import { emailHtml, emailText, fromHeader, type EmailContent } from "./lib/emailTemplate";
import { issueEstimate, issueInvoice } from "./lib/issue";
import { requireOwned } from "./lib/owned";
import { shareUrl } from "./lib/share";
import { checkEmail, formatMoney, longDate } from "./lib/text";
import { isSuspended } from "./lib/suspended";

const DAY = 24 * 60 * 60 * 1000;
const DAILY_LIMIT = 50; // for each account
const DAILY_LIMIT_ALL = 300; // for the whole app

export const emailKind = v.union(
  v.literal("invoice"),
  v.literal("reminder"),
  v.literal("receipt"),
  v.literal("estimate"),
);

/** What the action needs to call the email service. */
const readyEmail = v.object({
  emailId: v.id("emails"),
  from: v.string(),
  to: v.string(),
  reply_to: v.string(),
  subject: v.string(),
  html: v.string(),
  text: v.string(),
});

async function reserve(
  ctx: MutationCtx,
  owner: string,
  mail: { to: string; subject: string; content: Omit<EmailContent, "business" | "look"> },
) {
  if (!canSendEmail(owner) || !env.EMAIL_FROM) {
    throw new ConvexError("Sending email isn't set up for this account yet.");
  }
  const since = Date.now() - DAY;
  const mine = await ctx.db
    .query("emails")
    .withIndex("by_owner", (q) => q.eq("owner", owner).gt("_creationTime", since))
    .take(DAILY_LIMIT);
  const all = await ctx.db
    .query("emails")
    .withIndex("by_creation_time", (q) => q.gt("_creationTime", since))
    .take(DAILY_LIMIT_ALL);
  if (mine.length >= DAILY_LIMIT || all.length >= DAILY_LIMIT_ALL) {
    throw new ConvexError("You've reached today's email limit. Please try again tomorrow.");
  }

  const settings = await loadSettings(ctx, owner);
  const to = checkEmail(mail.to);
  const subject = checkText(mail.subject, "subject", MAX_LINE)
    .replace(/[\r\n]+/g, " ")
    .trim();
  checkText(mail.content.message, "message", 5000);
  const content = { ...mail.content, business: settings.business_name, look: await loadLook(ctx, owner) };
  const emailId = await ctx.db.insert("emails", {
    owner,
    to,
    subject,
    status: "sending",
    error: "",
  });
  return {
    emailId,
    from: fromHeader(settings.business_name, env.EMAIL_FROM),
    to,
    reply_to: settings.email,
    subject,
    html: emailHtml(content),
    text: emailText(content),
  };
}

async function balanceOf(ctx: MutationCtx, invoice: Doc<"invoices">) {
  const payments = await ctx.db
    .query("payments")
    .withIndex("by_invoice_id_and_date", (q) => q.eq("invoice_id", invoice._id))
    .collect();
  return Math.max(sum([invoice.total_amount, ...payments.map((p) => -p.amount)]), 0);
}

async function invoiceContent(
  ctx: MutationCtx,
  invoice: Doc<"invoices">,
  job: Doc<"jobs">,
  kind: "invoice" | "reminder" | "receipt",
  message: string,
  token: string,
) {
  const share_token = invoice.share_token ?? token;
  if (!invoice.share_token) await ctx.db.patch(invoice._id, { share_token });
  const balance = await balanceOf(ctx, invoice);
  const due = invoice.due_date ? `Due ${longDate(invoice.due_date)}` : "";
  return {
    heading: `Invoice ${invoice.invoice_number}`,
    amount: kind === "receipt" ? "" : formatMoney(balance, job.currency),
    line:
      kind !== "receipt"
        ? due
        : balance > 0
          ? `${formatMoney(balance, job.currency)} left to pay`
          : "Paid in full",
    message,
    button: { label: "View invoice", url: shareUrl(share_token) },
  };
}

/** Checks ownership and limits, and writes the email down before it is sent. */
export const begin = internalMutation({
  args: {
    kind: emailKind,
    id: v.string(),
    to: v.string(),
    subject: v.string(),
    message: v.string(),
    token: v.string(),
  },
  returns: readyEmail,
  handler: async (ctx, { kind, id, to, subject, message, token }) => {
    const owner = await requireOwner(ctx);
    if (kind === "estimate") {
      const estimateId = ctx.db.normalizeId("estimates", id);
      if (!estimateId) throw new ConvexError("Estimate not found.");
      const estimate = await requireOwned(ctx, "estimates", estimateId);
      const job = await ctx.db.get(estimate.job_id);
      const share_token = estimate.share_token ?? token;
      if (!estimate.share_token) await ctx.db.patch(estimate._id, { share_token });
      return await reserve(ctx, owner, {
        to,
        subject,
        content: {
          heading: `Estimate ${estimate.estimate_number}`,
          amount: formatMoney(estimate.total_amount, job?.currency ?? "USD"),
          line: estimate.good_until ? `Good until ${longDate(estimate.good_until)}` : "",
          message,
          button: { label: "View estimate", url: shareUrl(share_token) },
        },
      });
    }
    const invoiceId = ctx.db.normalizeId("invoices", id);
    if (!invoiceId) throw new ConvexError("Invoice not found.");
    const { invoice, job } = await requireInvoice(ctx, invoiceId);
    if (invoice.status === "void") throw new ConvexError("This invoice is void.");
    return await reserve(ctx, owner, {
      to,
      subject,
      content: await invoiceContent(ctx, invoice, job, kind, message, token),
    });
  },
});

/** Records how it went. Only a sent email changes the invoice or estimate. */
export const finish = internalMutation({
  args: {
    emailId: v.id("emails"),
    error: v.string(), // "" when it was sent
    kind: v.union(emailKind, v.literal("notice")),
    id: v.string(),
    automatic: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, { emailId, error, kind, id, automatic }) => {
    const email = await ctx.db.get(emailId);
    if (!email) return null;
    await ctx.db.patch(emailId, {
      status: error ? "failed" : "sent",
      error: error.slice(0, 500),
    });
    if (kind === "notice" || (error && !automatic)) return null;

    if (kind === "estimate") {
      const estimateId = ctx.db.normalizeId("estimates", id);
      const estimate = estimateId && (await ctx.db.get(estimateId));
      if (!estimate) return null;
      if (estimate.status !== "accepted") await issueEstimate(ctx, estimate);
      await record(ctx, email.owner, await ctx.db.get(estimate.job_id), {
        kind: "email",
        title: `Estimate ${estimate.estimate_number} sent`,
        detail: `To ${email.to}`,
        estimate_id: estimate._id,
      });
      return null;
    }

    const invoiceId = ctx.db.normalizeId("invoices", id);
    const invoice = invoiceId && (await ctx.db.get(invoiceId));
    const job = invoice && (await ctx.db.get(invoice.job_id));
    if (!invoice || !job) return null;
    if (error) {
      await record(ctx, email.owner, job, {
        kind: "invoice", // not "email": the client was not reached
        title: `Reminder for invoice ${invoice.invoice_number} was not sent`,
        detail: error.slice(0, 200),
        invoice_id: invoice._id,
      });
      return null;
    }
    if (kind === "invoice") await issueInvoice(ctx, invoice);
    const titles = {
      invoice: `Invoice ${invoice.invoice_number} sent`,
      reminder: automatic
        ? `Automatic reminder sent for invoice ${invoice.invoice_number}`
        : `Reminder sent for invoice ${invoice.invoice_number}`,
      receipt: `Receipt sent for invoice ${invoice.invoice_number}`,
    };
    await record(ctx, email.owner, job, {
      kind: "email",
      title: titles[kind],
      detail: `To ${email.to}`,
      invoice_id: invoice._id,
    });
    return null;
  },
});

/** An automatic reminder. Returns null when it should no longer go out. */
export const beginReminder = internalMutation({
  args: { invoiceId: v.id("invoices"), today: v.string(), token: v.string() },
  returns: v.union(v.null(), readyEmail),
  handler: async (ctx, { invoiceId, today, token }) => {
    const invoice = await ctx.db.get(invoiceId);
    const job = invoice && (await ctx.db.get(invoice.job_id));
    if (!invoice || !job || !isOpen(invoice)) return null;
    if (invoice.last_reminder === today || !job.client_email || !canSendEmail(job.owner)) {
      return null;
    }
    if (await isSuspended(ctx, job.owner)) return null;
    await ctx.db.patch(invoice._id, { last_reminder: today });

    const client = job.client_id ? await ctx.db.get(job.client_id) : null;
    const settings = await loadSettings(ctx, job.owner);
    const hello = `Hi ${client?.contact_name.split(" ")[0] || job.client_name || "there"},`;
    const amount = formatMoney(await balanceOf(ctx, invoice), job.currency);
    const isDue = invoice.due_date === today;
    const when = longDate(invoice.due_date);
    const message = isDue
      ? `${hello}\n\nInvoice ${invoice.invoice_number} for ${amount} is due today.`
      : `${hello}\n\nInvoice ${invoice.invoice_number} for ${amount} was due on ${when}. Could you let me know when to expect payment?`;
    const thanks = `\n\nIf you've already paid, thank you, and please ignore this email.\n\n${settings.business_name}`;
    return await reserve(ctx, job.owner, {
      to: job.client_email,
      subject: `Invoice ${invoice.invoice_number} is ${isDue ? "due today" : "overdue"}`,
      content: await invoiceContent(ctx, invoice, job, "reminder", message + thanks, token),
    });
  },
});

/** Tells the user that a client opened something. Skipped quietly if it can't. */
export const beginNotice = internalMutation({
  args: { activityId: v.id("activity") },
  returns: v.union(v.null(), readyEmail),
  handler: async (ctx, { activityId }) => {
    const entry = await ctx.db.get(activityId);
    if (!entry || !canSendEmail(entry.owner)) return null;
    if (await isSuspended(ctx, entry.owner)) return null;
    const settings = await loadSettings(ctx, entry.owner);
    if (!settings.notify_opened || !settings.email) return null;
    const job = entry.job_id ? await ctx.db.get(entry.job_id) : null;
    const number = await openedName(ctx, entry.invoice_id, entry.estimate_id);
    return await reserve(ctx, entry.owner, {
      to: settings.email,
      subject: `${number} was opened`,
      content: {
        heading: number,
        amount: "",
        line: job?.client_name ?? "",
        message: `${job?.client_name || "Your client"} opened ${number.toLowerCase()} for the first time.`,
        button: null,
      },
    });
  },
});

async function openedName(
  ctx: MutationCtx,
  invoiceId: Id<"invoices"> | null,
  estimateId: Id<"estimates"> | null,
) {
  const invoice = invoiceId && (await ctx.db.get(invoiceId));
  if (invoice) return `Invoice ${invoice.invoice_number}`;
  const estimate = estimateId && (await ctx.db.get(estimateId));
  return estimate ? `Estimate ${estimate.estimate_number}` : "Your link";
}
