import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { refreshStatus } from "./billing";

/** A draft becomes a real invoice the moment it is sent. */
export async function issueInvoice(ctx: MutationCtx, invoice: Doc<"invoices">) {
  await ctx.db.patch(invoice._id, {
    sent_at: invoice.sent_at ?? Date.now(),
    ...(invoice.status === "draft" && { status: "unpaid" as const }),
  });
  if (invoice.status === "draft") await refreshStatus(ctx, invoice._id);
}

/** Sending an estimate also moves its job from Lead to Quoted. */
export async function issueEstimate(ctx: MutationCtx, estimate: Doc<"estimates">) {
  await ctx.db.patch(estimate._id, {
    sent_at: Date.now(),
    ...(estimate.status === "draft" && { status: "sent" as const }),
  });
  const job = await ctx.db.get(estimate.job_id);
  if (job?.status === "lead") await ctx.db.patch(job._id, { status: "quoted" });
}
