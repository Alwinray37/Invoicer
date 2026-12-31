import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { findOwnedJob, requireJob, requireOwner } from "./lib/access";
import { record } from "./lib/activity";
import {
  checkDate,
  checkNumber,
  checkOptionalText,
  checkText,
  MAX_LINE,
  checkCurrency,
} from "./lib/billing";
import { jobInvoices, jobMoney, moneyValidator } from "./lib/book";
import { linkClients } from "./lib/clients";
import { docFields } from "./lib/defaults";
import { requireOwned } from "./lib/owned";
import { checkEmail } from "./lib/text";
import schema, { billingType, jobStatus } from "./schema";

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

/** Everything the job page shows, in one live query. */
export const dashboard = query({
  // A plain string because it comes from the URL. A malformed id returns null.
  args: { jobId: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      job: jobDoc,
      workItems: v.array(workItemDoc),
      invoices: v.array(invoiceDoc.extend({ paid: v.number() })),
      money: moneyValidator,
      client: v.union(v.null(), schema.tables.clients.validator.extend(docFields("clients"))),
      estimates: v.array(schema.tables.estimates.validator.extend(docFields("estimates"))),
      todos: v.array(schema.tables.todos.validator.extend(docFields("todos"))),
      activity: v.array(schema.tables.activity.validator.extend(docFields("activity"))),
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
    const invoices = await jobInvoices(ctx, job);

    return {
      job,
      workItems,
      invoices,
      money: jobMoney(
        job,
        workItems.filter((item) => !item.invoice_id),
        invoices,
      ),
      client: job.client_id ? await ctx.db.get(job.client_id) : null,
      estimates: await ctx.db
        .query("estimates")
        .withIndex("by_job_id", (q) => q.eq("job_id", job._id))
        .order("desc")
        .collect(),
      todos: await ctx.db
        .query("todos")
        .withIndex("by_job_id", (q) => q.eq("job_id", job._id))
        .collect(),
      activity: await ctx.db
        .query("activity")
        .withIndex("by_job_id", (q) => q.eq("job_id", job._id))
        .order("desc")
        .take(30),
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
    // Pick a client, or leave this out and the typed name finds or makes one.
    clientId: v.optional(v.id("clients")),
    status: v.optional(jobStatus),
    due_date: v.optional(v.string()),
    note: v.optional(v.string()),
  },
  returns: v.id("jobs"),
  handler: async (ctx, { clientId, note, ...args }) => {
    const owner = await requireOwner(ctx);
    const client = clientId ? await requireOwned(ctx, "clients", clientId) : null;
    const jobId = await ctx.db.insert("jobs", {
      ...args,
      ...(client
        ? {
            client_id: client._id,
            client_name: client.name,
            client_email: client.email,
            client_address: client.address,
          }
        : {
            client_name: checkOptionalText(args.client_name.trim(), "client name", MAX_LINE),
            client_email: args.client_email.trim() && checkEmail(args.client_email),
            client_address: checkOptionalText(args.client_address, "address", 1000),
          }),
      owner,
      name: checkText(args.name, "job name", MAX_LINE),
      currency: checkCurrency(args.currency),
      hourly_rate: checkNumber(args.hourly_rate, "rate"),
      status: args.status ?? "active",
      due_date: args.due_date && checkDate(args.due_date, "due date"),
    });
    if (!client) await linkClients(ctx, owner);
    if (note?.trim()) {
      const job = await ctx.db.get(jobId);
      const detail = checkOptionalText(note.trim(), "note", 5000);
      await record(ctx, owner, job, { kind: "note", title: "Note", detail });
    }
    return jobId;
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

/** The whole "Edit job" form. */
export const update = mutation({
  args: {
    jobId: v.id("jobs"),
    name: v.string(),
    clientId: v.union(v.id("clients"), v.null()),
    due_date: v.string(),
    billing_type: billingType,
    hourly_rate: v.number(),
    currency: v.string(),
    estimate_amount: v.union(v.number(), v.null()),
    estimate_hours: v.union(v.number(), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, { jobId, clientId, ...args }) => {
    const job = await requireJob(ctx, jobId);
    const client = clientId ? await requireOwned(ctx, "clients", clientId) : null;
    checkCurrency(args.currency);
    if (args.currency !== job.currency) {
      const billed = await ctx.db
        .query("invoices")
        .withIndex("by_job_id", (q) => q.eq("job_id", job._id))
        .first();
      if (billed) throw new ConvexError("This job has invoices, so its currency can't change.");
    }
    await ctx.db.patch(job._id, {
      name: checkText(args.name, "job name", MAX_LINE),
      due_date: args.due_date && checkDate(args.due_date, "due date"),
      billing_type: args.billing_type,
      hourly_rate: checkNumber(args.hourly_rate, "rate"),
      currency: args.currency,
      estimate_amount: args.estimate_amount
        ? checkNumber(args.estimate_amount, "estimate")
        : undefined,
      estimate_hours: args.estimate_hours
        ? checkNumber(args.estimate_hours, "number of hours")
        : undefined,
      ...(client && {
        client_id: client._id,
        client_name: client.name,
        client_email: client.email,
        client_address: client.address,
      }),
    });
    return null;
  },
});

export const setStatus = mutation({
  // `today` comes from the browser, because only it knows the user's time zone.
  args: { jobId: v.id("jobs"), status: jobStatus, today: v.string() },
  returns: v.null(),
  handler: async (ctx, { jobId, status, today }) => {
    const job = await requireJob(ctx, jobId);
    await ctx.db.patch(job._id, {
      status,
      // Archiving a finished job keeps the day it was finished.
      done_date:
        status === "done" ? checkDate(today) : status === "archived" ? job.done_date : undefined,
    });
    return null;
  },
});
