import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

const MAX_VALUE = 99_999_999.99; // same ceiling as the old numeric(10,2) columns

/** Postgres rounded money to cents for us. Convex stores plain numbers. */
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function sum(values: number[]) {
  return round2(values.reduce((total, n) => total + n, 0));
}

export function checkNumber(value: number, label: string) {
  if (!Number.isFinite(value) || value < 0 || value > MAX_VALUE) {
    throw new ConvexError(`Please enter a valid ${label}.`);
  }
  return round2(value);
}

export function checkPositive(value: number, label: string) {
  const checked = checkNumber(value, label);
  if (checked === 0) throw new ConvexError(`Please enter a valid ${label}.`);
  return checked;
}

export function checkDate(value: string, label = "date") {
  const parsed = new Date(`${value}T00:00:00Z`);
  const valid =
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().startsWith(value);
  if (!valid) throw new ConvexError(`Please enter a valid ${label}.`);
  return value;
}

export function checkText(value: string, label: string) {
  if (!value.trim()) throw new ConvexError(`Please enter a ${label}.`);
  return value;
}

/** Hourly jobs price an item from its hours. Otherwise the typed amount is used. */
export function priceItem(job: Doc<"jobs">, input: { hours: number; amount: number }) {
  const hours = checkNumber(input.hours, "number of hours");
  const amount =
    job.billing_type === "hourly" && hours > 0
      ? checkNumber(hours * job.hourly_rate, "amount")
      : checkPositive(input.amount, "amount");
  return { hours, amount };
}

export function invoiceTotals(job: Doc<"jobs">, items: { hours: number; amount: number }[]) {
  return {
    total_hours: job.billing_type === "flat" ? null : sum(items.map((i) => i.hours)),
    total_amount: sum(items.map((i) => i.amount)),
  };
}

export function paymentStatus(paid: number, total: number) {
  if (paid <= 0) return "unpaid" as const;
  return paid >= total ? ("paid" as const) : ("partial" as const);
}

/** Recalculates an invoice's status from the payments logged against it. */
export async function refreshStatus(ctx: MutationCtx, invoiceId: Id<"invoices">) {
  const invoice = await ctx.db.get(invoiceId);
  if (!invoice || invoice.status === "void" || invoice.status === "draft") return;
  const payments = await ctx.db
    .query("payments")
    .withIndex("by_invoice_id_and_date", (q) => q.eq("invoice_id", invoiceId))
    .collect();
  const paid = sum(payments.map((p) => p.amount));
  await ctx.db.patch(invoiceId, { status: paymentStatus(paid, invoice.total_amount) });
}
