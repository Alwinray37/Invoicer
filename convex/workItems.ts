import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, type MutationCtx } from "./_generated/server";
import { requireJob } from "./lib/access";
import { checkDate, checkText, invoiceTotals, priceItem, refreshStatus } from "./lib/billing";

const itemFields = {
  description: v.string(),
  date: v.string(),
  hours: v.number(),
  amount: v.number(),
};

async function requireItem(ctx: MutationCtx, itemId: Id<"work_items">) {
  const item = await ctx.db.get(itemId);
  if (!item) throw new ConvexError("Work item not found.");
  const job = await requireJob(ctx, item.job_id);
  return { item, job };
}

export const add = mutation({
  args: { jobId: v.id("jobs"), ...itemFields },
  returns: v.id("work_items"),
  handler: async (ctx, { jobId, ...input }) => {
    const job = await requireJob(ctx, jobId);
    return await ctx.db.insert("work_items", {
      job_id: job._id,
      description: checkText(input.description, "description"),
      date: checkDate(input.date),
      ...priceItem(job, input),
      invoice_id: null,
    });
  },
});

/** Edits an item. If it is already billed, its invoice is brought up to date too. */
export const update = mutation({
  args: { itemId: v.id("work_items"), ...itemFields },
  returns: v.null(),
  handler: async (ctx, { itemId, ...input }) => {
    const { item, job } = await requireItem(ctx, itemId);
    await ctx.db.patch(item._id, {
      description: checkText(input.description, "description"),
      date: checkDate(input.date),
      ...priceItem(job, input, item.invoice_id ? item : undefined),
    });

    const invoiceId = item.invoice_id;
    if (invoiceId) {
      const items = await ctx.db
        .query("work_items")
        .withIndex("by_invoice_id_and_date", (q) => q.eq("invoice_id", invoiceId))
        .collect();
      await ctx.db.patch(invoiceId, invoiceTotals(job, items));
      await refreshStatus(ctx, invoiceId);
    }
    return null;
  },
});

export const remove = mutation({
  args: { itemId: v.id("work_items") },
  returns: v.null(),
  handler: async (ctx, { itemId }) => {
    const { item } = await requireItem(ctx, itemId);
    if (item.invoice_id) {
      throw new ConvexError("This item is on an invoice, so it can't be deleted.");
    }
    await ctx.db.delete(item._id);
    return null;
  },
});
