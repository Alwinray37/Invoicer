import { ConvexError } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

// These helpers replace Supabase Row Level Security. Every public function
// goes through one of them, so users only ever reach their own data.

export async function requireOwner(ctx: QueryCtx | MutationCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError("Please sign in again.");
  return identity.tokenIdentifier;
}

/** The job, or null when it does not exist or belongs to someone else. */
export async function findOwnedJob(ctx: QueryCtx | MutationCtx, jobId: Id<"jobs">) {
  const owner = await requireOwner(ctx);
  const job = await ctx.db.get(jobId);
  return job && job.owner === owner ? job : null;
}

export async function requireJob(ctx: MutationCtx, jobId: Id<"jobs">) {
  const job = await findOwnedJob(ctx, jobId);
  if (!job) throw new ConvexError("Job not found.");
  return job;
}

export async function requireInvoice(ctx: MutationCtx, invoiceId: Id<"invoices">) {
  const invoice = await ctx.db.get(invoiceId);
  const job = invoice && (await findOwnedJob(ctx, invoice.job_id));
  if (!invoice || !job) throw new ConvexError("Invoice not found.");
  return { invoice, job };
}
