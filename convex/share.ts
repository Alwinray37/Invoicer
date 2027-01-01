import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
  action,
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { requireInvoice } from "./lib/access";
import { sum } from "./lib/billing";
import { loadLook, loadSettings } from "./lib/defaults";
import { lookFields } from "./lib/look";
import { requireOwned } from "./lib/owned";
import { newToken, shareUrl } from "./lib/share";
import { pushOpened } from "./push";

// The two public functions here need no sign-in: the secret in the link is the
// key. They must only ever return what is printed on the invoice or estimate.

const NEW_VISIT = 30 * 60 * 1000; // a refresh soon after isn't another visit

async function findShared(ctx: QueryCtx | MutationCtx, token: string) {
  if (token.length < 32) return null;
  const invoice = await ctx.db
    .query("invoices")
    .withIndex("by_share_token", (q) => q.eq("share_token", token))
    .unique();
  const estimate = invoice
    ? null
    : await ctx.db
        .query("estimates")
        .withIndex("by_share_token", (q) => q.eq("share_token", token))
        .unique();
  const doc = invoice ?? estimate;
  const job = doc && (await ctx.db.get(doc.job_id));
  return job ? { invoice, estimate, job } : null;
}

const line = v.object({
  description: v.string(),
  date: v.string(),
  hours: v.number(),
  amount: v.number(),
  rate: v.optional(v.number()),
});

export const get = query({
  args: { token: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      type: v.union(v.literal("invoice"), v.literal("estimate")),
      number: v.string(),
      status: v.string(),
      currency: v.string(),
      billing_type: v.string(),
      issued_date: v.string(),
      due_date: v.string(), // for an estimate, the date it is good until
      sent_at: v.union(v.number(), v.null()),
      total_hours: v.union(v.number(), v.null()),
      total_amount: v.number(),
      paid: v.number(),
      notes: v.string(),
      items: v.array(line),
      from: v.object({
        name: v.string(),
        email: v.string(),
        address: v.string(),
        payment_details: v.string(),
      }),
      to: v.object({ name: v.string(), contact_name: v.string(), address: v.string() }),
      look: lookFields.extend({ logo_url: v.string() }),
    }),
  ),
  handler: async (ctx, { token }) => {
    const shared = await findShared(ctx, token);
    if (!shared) return null;
    const { invoice, estimate, job } = shared;
    const settings = await loadSettings(ctx, job.owner);
    const client = job.client_id ? await ctx.db.get(job.client_id) : null;
    const look = await loadLook(ctx, job.owner);
    // What the invoice leaves out must not travel with it either.
    const showHours = look.show_hours && job.billing_type !== "flat";
    const common = {
      look,
      currency: job.currency,
      billing_type: job.billing_type,
      to: {
        name: job.client_name,
        contact_name: client?.contact_name ?? "",
        address: job.client_address,
      },
    };
    if (invoice) {
      // A void invoice shows the copy it kept, because its items were let go.
      const items =
        invoice.voided_items ??
        (await ctx.db
          .query("work_items")
          .withIndex("by_invoice_id_and_date", (q) => q.eq("invoice_id", invoice._id))
          .collect());
      const payments = await ctx.db
        .query("payments")
        .withIndex("by_invoice_id_and_date", (q) => q.eq("invoice_id", invoice._id))
        .collect();
      const paid = sum(payments.map((p) => p.amount));
      const nothingDue = invoice.status === "void" || paid >= invoice.total_amount;
      return {
        ...common,
        type: "invoice" as const,
        number: invoice.invoice_number,
        status: invoice.status,
        issued_date: invoice.issued_date,
        due_date: invoice.due_date,
        sent_at: invoice.sent_at ?? null,
        total_hours: showHours ? invoice.total_hours : null,
        total_amount: invoice.total_amount,
        paid,
        notes: invoice.notes,
        items: items.map(({ description, date, hours, amount, rate }) => ({
          description,
          date: look.show_dates ? date : "",
          hours: showHours ? hours : 0,
          amount,
          ...(showHours && { rate }),
        })),
        from: {
          name: invoice.payable_to || settings.business_name,
          email: settings.email,
          address: settings.address,
          // Bank details are only for someone who still has to pay.
          payment_details: nothingDue ? "" : invoice.payable_details,
        },
      };
    }
    if (!estimate) return null;
    return {
      ...common,
      type: "estimate" as const,
      number: estimate.estimate_number,
      status: estimate.status,
      issued_date: "",
      due_date: estimate.good_until,
      sent_at: estimate.sent_at ?? null,
      total_hours: null,
      total_amount: estimate.total_amount,
      paid: 0,
      notes: estimate.terms,
      items: estimate.items.map((item) => ({ ...item, date: "", hours: 0 })),
      from: {
        name: settings.business_name,
        email: settings.email,
        address: settings.address,
        payment_details: "",
      },
    };
  },
});

/** Notes that the client looked. The owner opening their own link doesn't count. */
export const opened = mutation({
  args: { token: v.string() },
  returns: v.null(),
  handler: async (ctx, { token }) => {
    const shared = await findShared(ctx, token);
    if (!shared) return null;
    const { invoice, estimate, job } = shared;
    const identity = await ctx.auth.getUserIdentity();
    if (identity?.tokenIdentifier === job.owner) return null;

    const seen: Doc<"activity"> | null = invoice
      ? await ctx.db
          .query("activity")
          .withIndex("by_invoice_id_and_kind", (q) =>
            q.eq("invoice_id", invoice._id).eq("kind", "opened"),
          )
          .first()
      : await ctx.db
          .query("activity")
          .withIndex("by_estimate_id_and_kind", (q) =>
            q.eq("estimate_id", estimate!._id).eq("kind", "opened"),
          )
          .first();
    const now = Date.now();
    if (seen) {
      if (now - (seen.last_at ?? 0) > NEW_VISIT) {
        await ctx.db.patch(seen._id, { count: (seen.count ?? 1) + 1, last_at: now });
      }
      return null;
    }
    const activityId = await ctx.db.insert("activity", {
      owner: job.owner,
      client_id: job.client_id ?? null,
      job_id: job._id,
      invoice_id: invoice?._id ?? null,
      estimate_id: estimate?._id ?? null,
      kind: "opened",
      title: invoice
        ? `Invoice ${invoice.invoice_number} opened`
        : `Estimate ${estimate!.estimate_number} opened`,
      detail: "",
      count: 1,
      last_at: now,
    });
    const settings = await loadSettings(ctx, job.owner);
    if (settings.notify_opened) {
      await ctx.scheduler.runAfter(0, internal.email.notifyOpened, { activityId });
    }
    await pushOpened(ctx, job, invoice ?? estimate!);
    return null;
  },
});

export const saveToken = internalMutation({
  args: {
    kind: v.union(v.literal("invoice"), v.literal("estimate")),
    id: v.string(),
    token: v.string(),
  },
  returns: v.string(),
  handler: async (ctx, { kind, id, token }) => {
    if (kind === "invoice") {
      const invoiceId = ctx.db.normalizeId("invoices", id);
      if (!invoiceId) throw new ConvexError("Invoice not found.");
      const { invoice } = await requireInvoice(ctx, invoiceId);
      if (invoice.share_token) return invoice.share_token;
      await ctx.db.patch(invoice._id, { share_token: token });
      return token;
    }
    const estimateId = ctx.db.normalizeId("estimates", id);
    if (!estimateId) throw new ConvexError("Estimate not found.");
    const estimate = await requireOwned(ctx, "estimates", estimateId);
    if (estimate.share_token) return estimate.share_token;
    await ctx.db.patch(estimate._id, { share_token: token });
    return token;
  },
});

/** The link a client can open without signing in. Made the first time it's needed. */
export const link = action({
  args: { kind: v.union(v.literal("invoice"), v.literal("estimate")), id: v.string() },
  returns: v.string(),
  handler: async (ctx, args): Promise<string> =>
    shareUrl(await ctx.runMutation(internal.share.saveToken, { ...args, token: newToken() })),
});

/** Stops the current link from working. Sending or sharing again makes a new one. */
export const turnOff = mutation({
  args: {
    document: v.union(
      v.object({ kind: v.literal("invoice"), id: v.id("invoices") }),
      v.object({ kind: v.literal("estimate"), id: v.id("estimates") }),
    ),
  },
  returns: v.null(),
  handler: async (ctx, { document }) => {
    const { _id } =
      document.kind === "invoice"
        ? (await requireInvoice(ctx, document.id)).invoice
        : await requireOwned(ctx, "estimates", document.id);
    await ctx.db.patch(_id, { share_token: undefined });
    return null;
  },
});
