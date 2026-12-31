import { ConvexError, v } from "convex/values";
import type { Infer } from "convex/values";
import type { FunctionReturnType } from "convex/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { action, env, internalAction, type ActionCtx } from "./_generated/server";
import { newToken } from "./lib/share";
import { emailKind } from "./outbox";

const MAX_PDF = 5_000_000; // characters of base64, about 3.7 MB

type Email = NonNullable<FunctionReturnType<typeof internal.outbox.begin>>;

/** Sends through Resend. Returns "" when it worked, or what went wrong. */
async function post(email: Email, attachment?: { filename: string; content: string }) {
  const { emailId, reply_to, ...fields } = email;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": emailId,
      },
      body: JSON.stringify({
        ...fields,
        ...(reply_to && { reply_to }),
        ...(attachment && { attachments: [attachment] }),
      }),
    });
    if (response.ok) return "";
    const body = await response.json().catch(() => null);
    return `${response.status}: ${body?.message ?? "The email service refused it."}`;
  } catch {
    return "The email service could not be reached.";
  }
}

async function deliver(
  ctx: ActionCtx,
  email: Email,
  done: { kind: Infer<typeof emailKind> | "notice"; id: string; automatic: boolean },
  attachment?: { filename: string; content: string },
) {
  const error = await post(email, attachment);
  if (error) console.error("Email not sent:", error);
  await ctx.runMutation(internal.outbox.finish, { emailId: email.emailId, error, ...done });
  return error;
}

/** Sends an invoice, reminder, receipt or estimate that the user has written. */
export const send = action({
  args: {
    kind: emailKind,
    id: v.string(),
    to: v.string(),
    subject: v.string(),
    message: v.string(),
    pdf: v.union(v.null(), v.object({ filename: v.string(), content: v.string() })),
  },
  returns: v.null(),
  handler: async (ctx, { pdf, ...args }) => {
    // Only a PDF of a sensible size. "JVBERi0" is how "%PDF-" looks in base64.
    if (pdf && (!pdf.content.startsWith("JVBERi0") || pdf.content.length > MAX_PDF)) {
      throw new ConvexError("That attachment can't be sent.");
    }
    const email: Email = await ctx.runMutation(internal.outbox.begin, {
      ...args,
      token: newToken(),
    });
    const attachment = pdf && {
      filename: `${pdf.filename
        .replace(/[^\w.-]+/g, "-")
        .replace(/\.pdf$/i, "")
        .slice(0, 80)}.pdf`,
      content: pdf.content,
    };
    const error = await deliver(
      ctx,
      email,
      { kind: args.kind, id: args.id, automatic: false },
      attachment ?? undefined,
    );
    if (error) throw new ConvexError("The email couldn't be sent. Nothing was changed.");
    return null;
  },
});

export const remind = internalAction({
  args: { invoiceId: v.id("invoices"), today: v.string() },
  returns: v.null(),
  handler: async (ctx, { invoiceId, today }) => {
    const email: Email | null = await ctx.runMutation(internal.outbox.beginReminder, {
      invoiceId,
      today,
      token: newToken(),
    });
    if (email) await deliver(ctx, email, { kind: "reminder", id: invoiceId, automatic: true });
    return null;
  },
});

export const notifyOpened = internalAction({
  args: { activityId: v.id("activity") },
  returns: v.null(),
  handler: async (ctx, { activityId }: { activityId: Id<"activity"> }) => {
    const email: Email | null = await ctx.runMutation(internal.outbox.beginNotice, { activityId });
    if (email) await deliver(ctx, email, { kind: "notice", id: activityId, automatic: true });
    return null;
  },
});
