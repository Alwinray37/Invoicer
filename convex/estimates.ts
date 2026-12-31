import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { requireJob, requireOwner } from "./lib/access";
import { record } from "./lib/activity";
import { checkDate, checkPositive, checkText, invoiceTotals, round2, sum } from "./lib/billing";
import { jobInvoices, ownedJobs, suggestNumber } from "./lib/book";
import { docFields, findSettings, loadSettings } from "./lib/defaults";
import { issueEstimate } from "./lib/issue";
import { findOwned, requireOwned } from "./lib/owned";
import { addDays, checkLength, formatMoney } from "./lib/text";
import schema from "./schema";

const formFields = {
  estimate_number: v.string(),
  items: v.array(v.object({ description: v.string(), amount: v.number() })),
  good_until: v.string(),
  terms: v.string(),
};

export const get = query({
  // A plain string because it comes from the URL. A malformed id returns null.
  args: { estimateId: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      estimate: schema.tables.estimates.validator.extend(docFields("estimates")),
      job: schema.tables.jobs.validator.extend(docFields("jobs")),
      contact_name: v.string(),
      business: v.object({ name: v.string(), email: v.string(), address: v.string() }),
      activity: v.array(schema.tables.activity.validator.extend(docFields("activity"))),
    }),
  ),
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("estimates", args.estimateId);
    const estimate = id && (await findOwned(ctx, "estimates", id));
    const job = estimate && (await ctx.db.get(estimate.job_id));
    if (!estimate || !job) return null;
    const settings = await loadSettings(ctx, estimate.owner);
    const client = job.client_id ? await ctx.db.get(job.client_id) : null;
    return {
      estimate,
      job,
      contact_name: client?.contact_name ?? "",
      business: {
        name: settings.business_name,
        email: settings.email,
        address: settings.address,
      },
      activity: await ctx.db
        .query("activity")
        .withIndex("by_estimate_id_and_kind", (q) => q.eq("estimate_id", estimate._id))
        .collect(),
    };
  },
});

async function checkForm(
  ctx: MutationCtx,
  owner: string,
  form: {
    estimate_number: string;
    items: { description: string; amount: number }[];
    good_until: string;
    terms: string;
  },
  except?: Id<"estimates">,
) {
  const estimate_number = checkLength(
    checkText(form.estimate_number, "estimate number").trim(),
    "estimate number",
    50,
  );
  const others = await ctx.db
    .query("estimates")
    .withIndex("by_owner", (q) => q.eq("owner", owner))
    .collect();
  if (others.some((e) => e.estimate_number === estimate_number && e._id !== except)) {
    throw new ConvexError(`Estimate number ${estimate_number} is already used.`);
  }
  if (form.items.length === 0) throw new ConvexError("Please add at least one line.");
  if (form.items.length > 100) throw new ConvexError("An estimate can have up to 100 lines.");
  const items = form.items.map((item) => ({
    description: checkLength(
      checkText(item.description, "description for each line").trim(),
      "description",
      1000,
    ),
    amount: checkPositive(item.amount, "amount for each line"),
  }));
  return {
    estimate_number,
    items,
    total_amount: checkPositive(sum(items.map((i) => i.amount)), "total"),
    good_until: form.good_until && checkDate(form.good_until, "good until date"),
    terms: checkLength(form.terms, "terms", 5000),
  };
}

export const create = mutation({
  args: { jobId: v.id("jobs"), ...formFields },
  returns: v.id("estimates"),
  handler: async (ctx, { jobId, ...input }) => {
    const job = await requireJob(ctx, jobId);
    const form = await checkForm(ctx, job.owner, input);
    const settings = await findSettings(ctx, job.owner);
    if (settings?.next_estimate_number === form.estimate_number) {
      await ctx.db.patch(settings._id, { next_estimate_number: "" });
    }
    return await ctx.db.insert("estimates", {
      ...form,
      owner: job.owner,
      job_id: job._id,
      status: "draft",
    });
  },
});

export const update = mutation({
  args: { estimateId: v.id("estimates"), ...formFields },
  returns: v.null(),
  handler: async (ctx, { estimateId, ...input }) => {
    const estimate = await requireOwned(ctx, "estimates", estimateId);
    if (estimate.status === "accepted") {
      throw new ConvexError("This estimate was accepted, so it can't be changed.");
    }
    await ctx.db.patch(estimate._id, await checkForm(ctx, estimate.owner, input, estimate._id));
    return null;
  },
});

export const remove = mutation({
  args: { estimateId: v.id("estimates") },
  returns: v.null(),
  handler: async (ctx, { estimateId }) => {
    const estimate = await requireOwned(ctx, "estimates", estimateId);
    if (estimate.status !== "draft") {
      throw new ConvexError("This estimate has been sent, so it can't be deleted.");
    }
    await ctx.db.delete(estimate._id);
    return null;
  },
});

/** For an estimate the user sent themselves, outside the app. */
export const markSent = mutation({
  args: { estimateId: v.id("estimates") },
  returns: v.null(),
  handler: async (ctx, { estimateId }) => {
    const estimate = await requireOwned(ctx, "estimates", estimateId);
    await issueEstimate(ctx, estimate);
    await record(ctx, estimate.owner, await ctx.db.get(estimate.job_id), {
      kind: "email",
      title: `Estimate ${estimate.estimate_number} sent`,
      detail: "Sent outside Invoicer",
      estimate_id: estimate._id,
    });
    return null;
  },
});

/**
 * The client said yes: the job becomes active at the estimate's price. With
 * `deposit`, half of it is put on a draft invoice, whose id is returned.
 */
export const accept = mutation({
  args: { estimateId: v.id("estimates"), deposit: v.boolean(), today: v.string() },
  returns: v.union(v.id("invoices"), v.null()),
  handler: async (ctx, { estimateId, deposit, today }) => {
    const owner = await requireOwner(ctx);
    const estimate = await requireOwned(ctx, "estimates", estimateId);
    if (estimate.status === "accepted") {
      throw new ConvexError("This estimate is already accepted.");
    }
    checkDate(today);
    const job = await requireJob(ctx, estimate.job_id);
    const total = estimate.total_amount;
    await ctx.db.patch(estimate._id, { status: "accepted", accepted_date: today });
    await ctx.db.patch(job._id, {
      status: "active",
      billing_type: "flat",
      hourly_rate: total,
      estimate_amount: total,
      estimate_hours: undefined,
      done_date: undefined,
    });
    await record(ctx, owner, job, {
      kind: "estimate",
      title: `Estimate ${estimate.estimate_number} accepted`,
      detail: formatMoney(total, job.currency),
      estimate_id: estimate._id,
    });
    if (!deposit) return null;

    const settings = await loadSettings(ctx, owner);
    const client = job.client_id ? await ctx.db.get(job.client_id) : null;
    const invoices = (
      await Promise.all((await ownedJobs(ctx, owner)).map((j) => jobInvoices(ctx, j)))
    )
      .flat()
      .sort((a, b) => b._creationTime - a._creationTime);
    const line = { hours: 0, amount: round2(total / 2) };
    const number = suggestNumber(settings.next_invoice_number, invoices);
    const invoiceId = await ctx.db.insert("invoices", {
      job_id: job._id,
      invoice_number: number,
      issued_date: today,
      due_date: addDays(today, client?.terms_days ?? settings.terms_days),
      ...invoiceTotals({ ...job, billing_type: "flat" }, [line]),
      status: "draft",
      notes: "",
      payable_to: settings.business_name,
      payable_details: settings.payment_details,
    });
    await ctx.db.insert("work_items", {
      job_id: job._id,
      description: `Deposit, 50% of estimate ${estimate.estimate_number}`,
      date: today,
      ...line,
      invoice_id: invoiceId,
    });
    const row = await findSettings(ctx, owner);
    if (row?.next_invoice_number === number) {
      await ctx.db.patch(row._id, { next_invoice_number: "" });
    }
    return invoiceId;
  },
});
