import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { findOwnedJob, requireInvoice, requireJob } from "./lib/access";
import { checkDate, checkOptionalText, checkText, invoiceTotals, MAX_LINE } from "./lib/billing";
import schema from "./schema";

const { jobs, invoices, payments } = schema.tables;

const MAX_ITEMS = 300; // keeps a voided invoice's copy of its items well under 1 MB

function billedItems(ctx: QueryCtx, invoiceId: Id<"invoices">) {
  return ctx.db
    .query("work_items")
    .withIndex("by_invoice_id_and_date", (q) => q.eq("invoice_id", invoiceId))
    .collect();
}

/** Everything the invoice page and the PDF need, in one live query. */
export const get = query({
  // A plain string because it comes from the URL. A malformed id returns null.
  args: { invoiceId: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      job: jobs.validator.extend({ _id: v.id("jobs"), _creationTime: v.number() }),
      invoice: invoices.validator.extend({ _id: v.id("invoices"), _creationTime: v.number() }),
      workItems: v.array(
        v.object({
          _id: v.id("work_items"),
          description: v.string(),
          date: v.string(),
          hours: v.number(),
          amount: v.number(),
          rate: v.optional(v.number()),
        }),
      ),
      payments: v.array(
        payments.validator.extend({ _id: v.id("payments"), _creationTime: v.number() }),
      ),
    }),
  ),
  handler: async (ctx, args) => {
    const invoiceId = ctx.db.normalizeId("invoices", args.invoiceId);
    const invoice = invoiceId && (await ctx.db.get(invoiceId));
    const job = invoice && (await findOwnedJob(ctx, invoice.job_id));
    if (!invoice || !job) return null;

    // A void invoice shows the copy it kept, because its items were let go.
    const workItems =
      invoice.voided_items?.map(({ item_id, ...item }) => ({ _id: item_id, ...item })) ??
      (await billedItems(ctx, invoice._id)).map(
        ({ _id, description, date, hours, amount, rate }) => ({
          _id,
          description,
          date,
          hours,
          amount,
          rate,
        }),
      );

    return {
      job,
      invoice,
      workItems,
      payments: await ctx.db
        .query("payments")
        .withIndex("by_invoice_id_and_date", (q) => q.eq("invoice_id", invoice._id))
        .order("desc")
        .collect(),
    };
  },
});

/**
 * Creates an invoice and marks its items as billed. A mutation is one
 * transaction, so an invoice can never be saved with only half its items linked.
 */
export const create = mutation({
  args: {
    jobId: v.id("jobs"),
    itemIds: v.array(v.id("work_items")),
    invoice_number: v.string(),
    issued_date: v.string(),
    due_date: v.string(),
    payable_to: v.string(),
    payable_details: v.string(),
    notes: v.string(),
  },
  returns: v.id("invoices"),
  handler: async (ctx, { jobId, itemIds, ...form }) => {
    const job = await requireJob(ctx, jobId);
    if (itemIds.length === 0) throw new ConvexError("Please select at least one work item.");
    if (itemIds.length > MAX_ITEMS) {
      throw new ConvexError(`An invoice can have at most ${MAX_ITEMS} work items.`);
    }

    const items = await Promise.all(
      [...new Set(itemIds)].map(async (id) => {
        const item = await ctx.db.get(id);
        if (!item || item.job_id !== job._id) throw new ConvexError("Work item not found.");
        if (item.invoice_id) {
          throw new ConvexError(`"${item.description}" is already on an invoice.`);
        }
        return item;
      }),
    );

    checkText(form.invoice_number, "invoice number", MAX_LINE);
    checkOptionalText(form.payable_to, "payable to name", MAX_LINE);
    checkOptionalText(form.payable_details, "payment details");
    checkOptionalText(form.notes, "notes");
    checkDate(form.issued_date, "issue date");
    if (form.due_date) checkDate(form.due_date, "due date");

    const invoiceId = await ctx.db.insert("invoices", {
      ...form,
      job_id: job._id,
      ...invoiceTotals(job, items),
      status: "unpaid",
    });
    for (const item of items) {
      await ctx.db.patch(item._id, { invoice_id: invoiceId });
    }
    return invoiceId;
  },
});

/** Cancels an invoice and frees its work items to be billed again. */
export const voidInvoice = mutation({
  args: { invoiceId: v.id("invoices") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { invoice } = await requireInvoice(ctx, args.invoiceId);
    if (invoice.status === "void") return null;
    const items = await billedItems(ctx, invoice._id);
    await ctx.db.patch(invoice._id, {
      status: "void",
      voided_items: items.map(({ _id, description, date, hours, amount, rate }) => ({
        item_id: _id,
        description,
        date,
        hours,
        amount,
        rate,
      })),
    });
    for (const item of items) {
      await ctx.db.patch(item._id, { invoice_id: null });
    }
    return null;
  },
});
