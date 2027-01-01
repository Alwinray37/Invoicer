import { v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { sum } from "./billing";
import { nextNumber } from "./defaults";

/** Where a job's money stands. The four parts add up to its price, if it has one. */
export const moneyValidator = v.object({
  paid: v.number(),
  awaiting: v.number(),
  ready: v.number(), // unbilled work plus draft invoices
  unbilled: v.number(), // the part of `ready` that is not on a draft yet
  unbilled_hours: v.number(),
  billed: v.number(), // sent invoices, never void ones
  price: v.union(v.number(), v.null()),
  left: v.union(v.number(), v.null()),
});

export type InvoiceWithPaid = Doc<"invoices"> & { paid: number };

export const isOpen = (invoice: { status: Doc<"invoices">["status"] }) =>
  invoice.status === "unpaid" || invoice.status === "partial";

/** The agreed price: an estimate, or the fee of a flat-fee job. */
export function priceOf(job: Doc<"jobs">) {
  if (job.estimate_amount) return job.estimate_amount;
  return job.billing_type === "flat" && job.hourly_rate > 0 ? job.hourly_rate : null;
}

export function jobMoney(
  job: Doc<"jobs">,
  unbilledItems: { hours: number; amount: number }[],
  invoices: InvoiceWithPaid[],
) {
  const real = invoices.filter((i) => i.status !== "void" && i.status !== "draft");
  const paid = sum(real.map((i) => Math.min(i.paid, i.total_amount)));
  const awaiting = sum(real.map((i) => Math.max(i.total_amount - i.paid, 0)));
  const unbilled = sum(unbilledItems.map((i) => i.amount));
  const ready = sum([
    unbilled,
    ...invoices.filter((i) => i.status === "draft").map((i) => i.total_amount),
  ]);
  const price = priceOf(job);
  return {
    paid,
    awaiting,
    ready,
    unbilled,
    unbilled_hours: sum(unbilledItems.map((i) => i.hours)),
    billed: sum(real.map((i) => i.total_amount)),
    price,
    left: price === null ? null : Math.max(sum([price, -paid, -awaiting, -ready]), 0),
  };
}

export async function jobInvoices(ctx: QueryCtx | MutationCtx, job: Doc<"jobs">) {
  const invoices = await ctx.db
    .query("invoices")
    .withIndex("by_job_id", (q) => q.eq("job_id", job._id))
    .order("desc")
    .collect();
  return await Promise.all(
    invoices.map(async (invoice): Promise<InvoiceWithPaid> => {
      const payments = await ctx.db
        .query("payments")
        .withIndex("by_invoice_id_and_date", (q) => q.eq("invoice_id", invoice._id))
        .collect();
      return { ...invoice, paid: sum(payments.map((p) => p.amount)) };
    }),
  );
}

export async function unbilledItems(ctx: QueryCtx | MutationCtx, job: Doc<"jobs">) {
  return await ctx.db
    .query("work_items")
    .withIndex("by_job_id_and_invoice_id", (q) => q.eq("job_id", job._id).eq("invoice_id", null))
    .collect();
}

export async function ownedJobs(ctx: QueryCtx | MutationCtx, owner: string) {
  return await ctx.db
    .query("jobs")
    .withIndex("by_owner", (q) => q.eq("owner", owner))
    .order("desc")
    .collect();
}

/** Every invoice number the user has used, newest first. */
async function usedNumbers(ctx: MutationCtx | QueryCtx, owner: string) {
  const jobs = await ownedJobs(ctx, owner);
  const lists = await Promise.all(
    jobs.map((job) =>
      ctx.db
        .query("invoices")
        .withIndex("by_job_id", (q) => q.eq("job_id", job._id))
        .collect(),
    ),
  );
  return lists.flat().sort((a, b) => b._creationTime - a._creationTime);
}

export async function isNumberTaken(
  ctx: MutationCtx,
  owner: string,
  number: string,
  except?: Doc<"invoices">["_id"],
) {
  const invoices = await usedNumbers(ctx, owner);
  // The replacement for a void invoice may keep its number.
  return invoices.some(
    (i) => i.invoice_number.trim() === number.trim() && i._id !== except && i.status !== "void",
  );
}

/** The number to offer next: from Settings, else one after the newest invoice. */
export function suggestNumber(
  saved: string,
  newestFirst: { invoice_number: string }[],
  first = "1001",
) {
  const used = new Set(newestFirst.map((i) => i.invoice_number.trim()));
  let number = saved || (newestFirst[0] ? nextNumber(newestFirst[0].invoice_number.trim()) : first);
  while (used.has(number)) number = nextNumber(number);
  return number;
}
