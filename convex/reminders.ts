import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { isOpen, jobInvoices, ownedJobs } from "./lib/book";
import { canSendEmail } from "./lib/canSendEmail";
import { findSettings } from "./lib/defaults";
import { addDays } from "./lib/text";

const WEEKS = 12; // after this, a person should be calling, not a robot

/**
 * Starts a check for each account that wants reminders and may send email.
 * Accounts are checked separately, so one with a lot of invoices can't hold up
 * the others.
 */
export const sweep = internalMutation({
  args: { today: v.optional(v.string()) }, // only tests pass a date
  returns: v.number(),
  handler: async (ctx, args) => {
    const today = args.today ?? new Date().toISOString().slice(0, 10);
    let accounts = 0;
    for await (const { owner, remind_on_due, remind_weekly } of ctx.db.query("settings")) {
      if (!(remind_on_due || remind_weekly) || !canSendEmail(owner)) continue;
      await ctx.scheduler.runAfter(0, internal.reminders.checkAccount, { owner, today });
      accounts++;
    }
    return accounts;
  },
});

/** Finds invoices due today, or a whole number of weeks ago, and reminds clients. */
export const checkAccount = internalMutation({
  args: { owner: v.string(), today: v.string() },
  returns: v.null(),
  handler: async (ctx, { owner, today }) => {
    const settings = await findSettings(ctx, owner);
    if (!settings) return null;
    const dates = new Set<string>();
    if (settings.remind_on_due) dates.add(today);
    if (settings.remind_weekly) {
      for (let week = 1; week <= WEEKS; week++) dates.add(addDays(today, -7 * week));
    }
    for (const job of await ownedJobs(ctx, owner)) {
      if (!job.client_email) continue;
      for (const invoice of await jobInvoices(ctx, job)) {
        if (!isOpen(invoice) || !dates.has(invoice.due_date)) continue;
        await ctx.scheduler.runAfter(0, internal.email.remind, { invoiceId: invoice._id, today });
      }
    }
    return null;
  },
});
