import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { findOwnedJob, requireJob, requireOwner } from "./lib/access";
import { checkCurrency, checkNumber, checkOptionalText, checkText, MAX_LINE, sum } from "./lib/billing";
import schema, { billingType } from "./schema";

const jobDoc = schema.tables.jobs.validator.extend({
  _id: v.id("jobs"),
  _creationTime: v.number(),
});
const workItemDoc = schema.tables.work_items.validator.extend({
  _id: v.id("work_items"),
  _creationTime: v.number(),
});
const invoiceDoc = schema.tables.invoices.validator.extend({
  _id: v.id("invoices"),
  _creationTime: v.number(),
});

/** The signed-in user's jobs, newest first. */
export const list = query({
  args: {},
  returns: v.array(jobDoc),
  handler: async (ctx) => {
    const owner = await requireOwner(ctx);
    return await ctx.db
      .query("jobs")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .order("desc")
      .collect();
  },
});

/** Everything the job dashboard shows, in one live query. */
export const dashboard = query({
  // A plain string because it comes from the URL. A malformed id returns null.
  args: { jobId: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      job: jobDoc,
      workItems: v.array(workItemDoc),
      invoices: v.array(invoiceDoc.extend({ paid: v.number() })),
    }),
  ),
  handler: async (ctx, args) => {
    const jobId = ctx.db.normalizeId("jobs", args.jobId);
    const job = jobId && (await findOwnedJob(ctx, jobId));
    if (!job) return null;

    const workItems = await ctx.db
      .query("work_items")
      .withIndex("by_job_id_and_date", (q) => q.eq("job_id", job._id))
      .order("desc")
      .collect();
    const invoices = await ctx.db
      .query("invoices")
      .withIndex("by_job_id", (q) => q.eq("job_id", job._id))
      .order("desc")
      .collect();

    return {
      job,
      workItems,
      invoices: await Promise.all(
        invoices.map(async (invoice) => {
          const payments = await ctx.db
            .query("payments")
            .withIndex("by_invoice_id_and_date", (q) => q.eq("invoice_id", invoice._id))
            .collect();
          return { ...invoice, paid: sum(payments.map((p) => p.amount)) };
        }),
      ),
    };
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    client_name: v.string(),
    client_email: v.string(),
    client_address: v.string(),
    billing_type: billingType,
    hourly_rate: v.number(),
    currency: v.string(),
  },
  returns: v.id("jobs"),
  handler: async (ctx, args) => {
    const owner = await requireOwner(ctx);
    return await ctx.db.insert("jobs", {
      ...args,
      owner,
      name: checkText(args.name, "job name", MAX_LINE),
      client_name: checkOptionalText(args.client_name, "client name", MAX_LINE),
      client_email: checkOptionalText(args.client_email, "client email", MAX_LINE),
      client_address: checkOptionalText(args.client_address, "client address"),
      currency: checkCurrency(args.currency),
      hourly_rate: checkNumber(args.hourly_rate, "rate"),
    });
  },
});

export const updateSettings = mutation({
  args: { jobId: v.id("jobs"), billing_type: billingType, hourly_rate: v.number() },
  returns: v.null(),
  handler: async (ctx, { jobId, billing_type, hourly_rate }) => {
    const job = await requireJob(ctx, jobId);
    await ctx.db.patch(job._id, {
      billing_type,
      hourly_rate: checkNumber(hourly_rate, "rate"),
    });
    return null;
  },
});
