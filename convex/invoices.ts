import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { findOwnedJob, requireInvoice, requireJob } from "./lib/access";
import { record } from "./lib/activity";
import { checkDate, checkText, invoiceTotals } from "./lib/billing";
import { isNumberTaken } from "./lib/book";
import { docFields, findSettings, loadSettings } from "./lib/defaults";
import { issueInvoice } from "./lib/issue";
import { checkLength } from "./lib/text";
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
      contact_name: v.string(),
      business: v.object({ name: v.string(), email: v.string(), address: v.string() }),
      activity: v.array(schema.tables.activity.validator.extend(docFields("activity"))),
    }),
  ),
  handler: async (ctx, args) => {
    const invoiceId = ctx.db.normalizeId("invoices", args.invoiceId);
    const invoice = invoiceId && (await ctx.db.get(invoiceId));
    const job = invoice && (await findOwnedJob(ctx, invoice.job_id));
    if (!invoice || !job) return null;
    const settings = await loadSettings(ctx, job.owner);
    const client = job.client_id ? await ctx.db.get(job.client_id) : null;

    return {
      job,
      invoice,
      contact_name: client?.contact_name ?? "",
      business: {
        name: settings.business_name,
        email: settings.email,
        address: settings.address,
      },
      activity: await ctx.db
        .query("activity")
        .withIndex("by_invoice_id_and_kind", (q) => q.eq("invoice_id", invoice._id))
        .collect(),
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

const formFields = {
  itemIds: v.array(v.id("work_items")),
  invoice_number: v.string(),
  issued_date: v.string(),
  due_date: v.string(),
  payable_to: v.string(),
  payable_details: v.string(),
  notes: v.string(),
};

type InvoiceForm = {
  invoice_number: string;
  issued_date: string;
  due_date: string;
  payable_to: string;
  payable_details: string;
  notes: string;
};

/** Loads the chosen items and refuses any that can't go on this invoice. */
async function requireBillable(
  ctx: MutationCtx,
  job: Doc<"jobs">,
  itemIds: Id<"work_items">[],
  invoiceId?: Id<"invoices">,
) {
  if (itemIds.length === 0) throw new ConvexError("Please select at least one work item.");
  return await Promise.all(
    [...new Set(itemIds)].map(async (id) => {
      const item = await ctx.db.get(id);
      if (!item || item.job_id !== job._id) throw new ConvexError("Work item not found.");
      if (item.invoice_id && item.invoice_id !== invoiceId) {
        throw new ConvexError(`"${item.description}" is already on an invoice.`);
      }
      return item;
    }),
  );
}

async function checkForm(
  ctx: MutationCtx,
  job: Doc<"jobs">,
  form: InvoiceForm,
  invoiceId?: Id<"invoices">,
) {
  const number = checkLength(
    checkText(form.invoice_number, "invoice number").trim(),
    "invoice number",
    50,
  );
  if (await isNumberTaken(ctx, job.owner, number, invoiceId)) {
    throw new ConvexError(`Invoice number ${number} is already used.`);
  }
  checkDate(form.issued_date, "issue date");
  if (form.due_date) checkDate(form.due_date, "due date");
  checkLength(form.payable_to, "business name", 200);
  checkLength(form.payable_details, "payment details", 2000);
  checkLength(form.notes, "message", 5000);
  return { ...form, invoice_number: number };
}

/** Once the number chosen in Settings is used, later ones follow on from it. */
async function useNumber(ctx: MutationCtx, owner: string, number: string) {
  const settings = await findSettings(ctx, owner);
  if (settings?.next_invoice_number === number) {
    await ctx.db.patch(settings._id, { next_invoice_number: "" });
  }
}

/**
 * Creates an invoice and marks its items as billed. A mutation is one
 * transaction, so an invoice can never be saved with only half its items linked.
 */
export const create = mutation({
  args: { jobId: v.id("jobs"), draft: v.optional(v.boolean()), ...formFields },
  returns: v.id("invoices"),
  handler: async (ctx, { jobId, itemIds, draft = false, ...input }) => {
    const job = await requireJob(ctx, jobId);
    const items = await requireBillable(ctx, job, itemIds);
    const form = await checkForm(ctx, job, input);
    const invoiceId = await ctx.db.insert("invoices", {
      ...form,
      job_id: job._id,
      ...invoiceTotals(job, items),
      status: draft ? "draft" : "unpaid",
    });
    for (const item of items) {
      await ctx.db.patch(item._id, { invoice_id: invoiceId });
    }
    await useNumber(ctx, job.owner, form.invoice_number);
    return invoiceId;
  },
});

async function requireDraft(ctx: MutationCtx, invoiceId: Id<"invoices">) {
  const found = await requireInvoice(ctx, invoiceId);
  if (found.invoice.status !== "draft") {
    throw new ConvexError("This invoice has been sent, so it can't be changed. Void it instead.");
  }
  return found;
}

async function invoiceItems(ctx: MutationCtx, invoiceId: Id<"invoices">) {
  return await ctx.db
    .query("work_items")
    .withIndex("by_invoice_id_and_date", (q) => q.eq("invoice_id", invoiceId))
    .collect();
}

/** Replaces everything on a draft, including which work it covers. */
export const updateDraft = mutation({
  args: { invoiceId: v.id("invoices"), ...formFields },
  returns: v.null(),
  handler: async (ctx, { invoiceId, itemIds, ...input }) => {
    const { invoice, job } = await requireDraft(ctx, invoiceId);
    const items = await requireBillable(ctx, job, itemIds, invoice._id);
    const form = await checkForm(ctx, job, input, invoice._id);
    const kept = new Set(items.map((item) => item._id));
    for (const item of await invoiceItems(ctx, invoice._id)) {
      if (!kept.has(item._id)) await ctx.db.patch(item._id, { invoice_id: null });
    }
    for (const item of items) await ctx.db.patch(item._id, { invoice_id: invoice._id });
    await ctx.db.patch(invoice._id, { ...form, ...invoiceTotals(job, items) });
    await useNumber(ctx, job.owner, form.invoice_number);
    return null;
  },
});

/** Deletes a draft. Its work goes back to being ready to bill. */
export const removeDraft = mutation({
  args: { invoiceId: v.id("invoices") },
  returns: v.null(),
  handler: async (ctx, { invoiceId }) => {
    const { invoice } = await requireDraft(ctx, invoiceId);
    for (const item of await invoiceItems(ctx, invoice._id)) {
      await ctx.db.patch(item._id, { invoice_id: null });
    }
    const activity = await ctx.db
      .query("activity")
      .withIndex("by_invoice_id_and_kind", (q) => q.eq("invoice_id", invoice._id))
      .collect();
    for (const entry of activity) await ctx.db.patch(entry._id, { invoice_id: null });
    await ctx.db.delete(invoice._id);
    return null;
  },
});

/** For invoices and reminders the user sent themselves, outside the app. */
export const markSent = mutation({
  args: {
    invoiceId: v.id("invoices"),
    kind: v.union(v.literal("invoice"), v.literal("reminder")),
  },
  returns: v.null(),
  handler: async (ctx, { invoiceId, kind }) => {
    const { invoice, job } = await requireInvoice(ctx, invoiceId);
    if (invoice.status === "void") throw new ConvexError("This invoice is void.");
    await issueInvoice(ctx, invoice);
    await record(ctx, job.owner, job, {
      kind: "email",
      title:
        kind === "invoice"
          ? `Invoice ${invoice.invoice_number} sent`
          : `Reminder sent for invoice ${invoice.invoice_number}`,
      detail: "Sent outside Invoicer",
      invoice_id: invoice._id,
    });
    return null;
  },
});

/** Cancels an invoice and frees its work items to be billed again. */
export const voidInvoice = mutation({
  args: { invoiceId: v.id("invoices") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { invoice, job } = await requireInvoice(ctx, args.invoiceId);
    if (invoice.status === "void") return null;
    if (invoice.status === "draft") {
      throw new ConvexError("This is a draft, so delete it instead of voiding it.");
    }
    await ctx.db.patch(invoice._id, { status: "void" });
    const items = await ctx.db
      .query("work_items")
      .withIndex("by_invoice_id_and_date", (q) => q.eq("invoice_id", invoice._id))
      .collect();
    for (const item of items) {
      await ctx.db.patch(item._id, { invoice_id: null });
    }
    await record(ctx, job.owner, job, {
      kind: "invoice",
      title: `Invoice ${invoice.invoice_number} voided`,
      detail: "Its work is ready to bill again",
      invoice_id: invoice._id,
    });
    return null;
  },
});
