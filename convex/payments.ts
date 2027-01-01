import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { requireInvoice } from "./lib/access";
import { checkDate, checkOptionalText, checkPositive, refreshStatus } from "./lib/billing";

const paymentFields = { amount: v.number(), date: v.string(), note: v.string() };

export const add = mutation({
  args: { invoiceId: v.id("invoices"), ...paymentFields },
  returns: v.id("payments"),
  handler: async (ctx, { invoiceId, amount, date, note }) => {
    const { invoice } = await requireInvoice(ctx, invoiceId);
    if (invoice.status === "void") {
      throw new ConvexError("Void invoices cannot accept new payments.");
    }
    const paymentId = await ctx.db.insert("payments", {
      invoice_id: invoice._id,
      amount: checkPositive(amount, "payment amount"),
      date: checkDate(date),
      note: checkOptionalText(note, "note"),
    });
    await refreshStatus(ctx, invoice._id);
    return paymentId;
  },
});

export const update = mutation({
  args: { paymentId: v.id("payments"), ...paymentFields },
  returns: v.null(),
  handler: async (ctx, { paymentId, amount, date, note }) => {
    const payment = await ctx.db.get(paymentId);
    if (!payment) throw new ConvexError("Payment not found.");
    const { invoice } = await requireInvoice(ctx, payment.invoice_id);
    if (invoice.status === "void") throw new ConvexError("Void invoices cannot be updated.");
    await ctx.db.patch(payment._id, {
      amount: checkPositive(amount, "payment amount"),
      date: checkDate(date),
      note: checkOptionalText(note, "note"),
    });
    await refreshStatus(ctx, invoice._id);
    return null;
  },
});
