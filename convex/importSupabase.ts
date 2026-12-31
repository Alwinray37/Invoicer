import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { env, internalMutation } from "./_generated/server";
import { round2, sum } from "./lib/billing";
import { billingType, invoiceStatus } from "./schema";

const text = v.union(v.string(), v.null());
const num = v.union(v.number(), v.null());

/**
 * One-time import of the old Supabase rows. Run it through
 * `npm run import:supabase`. Rows must be sorted oldest first so lists that
 * sort by creation time keep their order. All or nothing: any error undoes it.
 */
export const run = internalMutation({
  args: {
    clerkUserId: v.string(),
    jobs: v.array(
      v.object({
        id: v.string(),
        name: v.string(),
        client_name: text,
        client_email: text,
        client_address: text,
        billing_type: v.union(billingType, v.null()),
        hourly_rate: num,
        currency: text,
      }),
    ),
    invoices: v.array(
      v.object({
        id: v.string(),
        job_id: v.string(),
        invoice_number: v.string(),
        issued_date: v.string(),
        due_date: text,
        total_hours: num,
        total_amount: num,
        status: v.union(invoiceStatus, v.null()),
        notes: text,
        payable_to: text,
        payable_details: text,
      }),
    ),
    work_items: v.array(
      v.object({
        job_id: v.string(),
        description: v.string(),
        date: v.string(),
        hours: num,
        amount: num,
        invoice_id: text,
      }),
    ),
    payments: v.array(
      v.object({ invoice_id: v.string(), amount: v.number(), date: v.string(), note: text }),
    ),
  },
  returns: v.object({
    jobs: v.number(),
    invoices: v.number(),
    work_items: v.number(),
    payments: v.number(),
  }),
  handler: async (ctx, args) => {
    // Same format as `tokenIdentifier` on the user's sign-in token.
    const owner = `${env.CLERK_JWT_ISSUER_DOMAIN}|${args.clerkUserId}`;
    const existing = await ctx.db
      .query("jobs")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .first();
    if (existing) {
      throw new ConvexError("This account already has jobs, so nothing was imported.");
    }

    const oldJobs = new Map(args.jobs.map((job) => [job.id, job]));
    const jobIds = new Map<string, Id<"jobs">>();
    for (const job of args.jobs) {
      const id = await ctx.db.insert("jobs", {
        owner,
        name: job.name,
        client_name: job.client_name ?? "",
        client_email: job.client_email ?? "",
        client_address: job.client_address ?? "",
        billing_type: job.billing_type ?? "hourly",
        hourly_rate: job.hourly_rate ?? 0,
        currency: job.currency ?? "USD",
      });
      jobIds.set(job.id, id);
    }
    const newJobId = (oldId: string) => {
      const id = jobIds.get(oldId);
      if (!id) throw new ConvexError(`Missing job ${oldId}`);
      return id;
    };

    // Rows from before the amount column existed are priced from their hours.
    const items = args.work_items.map((item) => {
      const job = oldJobs.get(item.job_id);
      const hours = item.hours ?? 0;
      const rate = job?.billing_type === "flat" ? 1 : (job?.hourly_rate ?? 0);
      return { ...item, hours, amount: item.amount ?? round2(hours * rate) };
    });

    const invoiceIds = new Map<string, Id<"invoices">>();
    for (const { id: oldId, ...invoice } of args.invoices) {
      const billed = items.filter((item) => item.invoice_id === oldId);
      const id = await ctx.db.insert("invoices", {
        ...invoice,
        job_id: newJobId(invoice.job_id),
        due_date: invoice.due_date ?? "",
        total_amount: invoice.total_amount ?? sum(billed.map((i) => i.amount)),
        status: invoice.status ?? "unpaid",
        notes: invoice.notes ?? "",
        payable_to: invoice.payable_to ?? "",
        payable_details: invoice.payable_details ?? "",
      });
      invoiceIds.set(oldId, id);
    }

    for (const item of items) {
      await ctx.db.insert("work_items", {
        ...item,
        job_id: newJobId(item.job_id),
        invoice_id: (item.invoice_id && invoiceIds.get(item.invoice_id)) || null,
      });
    }

    for (const payment of args.payments) {
      const invoiceId = invoiceIds.get(payment.invoice_id);
      if (!invoiceId) throw new ConvexError(`Missing invoice ${payment.invoice_id}`);
      await ctx.db.insert("payments", {
        ...payment,
        invoice_id: invoiceId,
        note: payment.note ?? "",
      });
    }

    return {
      jobs: args.jobs.length,
      invoices: args.invoices.length,
      work_items: args.work_items.length,
      payments: args.payments.length,
    };
  },
});
