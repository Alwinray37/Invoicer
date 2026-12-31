import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { findOwnedJob, requireInvoice, requireJob } from "./lib/access";
import { checkDate, checkText, invoiceTotals } from "./lib/billing";
import schema from "./schema";

const { jobs, work_items, invoices, payments } = schema.tables;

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
        work_items.validator.extend({ _id: v.id("work_items"), _creationTime: v.number() }),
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

    return {
      job,
      invoice,
      workItems: await ctx.db
        .query("work_items")
        .withIndex("by_invoice_id_and_date", (q) => q.eq("invoice_id", invoice._id))
        .collect(),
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

    checkText(form.invoice_number, "invoice number");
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
    await ctx.db.patch(invoice._id, { status: "void" });
    const items = await ctx.db
      .query("work_items")
      .withIndex("by_invoice_id_and_date", (q) => q.eq("invoice_id", invoice._id))
      .collect();
    for (const item of items) {
      await ctx.db.patch(item._id, { invoice_id: null });
    }
    return null;
  },
});
