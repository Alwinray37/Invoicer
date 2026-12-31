import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { isOpen } from "./lib/book";
import { canSendEmail } from "./lib/canSendEmail";
import { loadSettings } from "./lib/defaults";
import { addDays } from "./lib/text";

const WEEKS = 12; // after this, a person should be calling, not a robot

/** Finds invoices due today, or a whole number of weeks ago, and reminds clients. */
export const sweep = internalMutation({
  args: { today: v.optional(v.string()) }, // only tests pass a date
  returns: v.number(),
  handler: async (ctx, args) => {
    const today = args.today ?? new Date().toISOString().slice(0, 10);
    let queued = 0;
    for (let week = 0; week <= WEEKS; week++) {
      const invoices = await ctx.db
        .query("invoices")
        .withIndex("by_due_date", (q) => q.eq("due_date", addDays(today, -7 * week)))
        .take(500);
      for (const invoice of invoices.filter(isOpen)) {
        const job = await ctx.db.get(invoice.job_id);
        if (!job || !job.client_email || !canSendEmail(job.owner)) continue;
        const settings = await loadSettings(ctx, job.owner);
        if (!(week === 0 ? settings.remind_on_due : settings.remind_weekly)) continue;
        await ctx.scheduler.runAfter(0, internal.email.remind, { invoiceId: invoice._id, today });
        queued++;
      }
    }
    return queued;
  },
});
