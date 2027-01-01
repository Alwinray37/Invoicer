import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

type Entry = {
  kind: Doc<"activity">["kind"];
  title: string;
  detail?: string;
  client_id?: Id<"clients"> | null;
  invoice_id?: Id<"invoices">;
  estimate_id?: Id<"estimates">;
};

/** Adds a line to the history of a job and its client. */
export async function record(
  ctx: MutationCtx,
  owner: string,
  job: Doc<"jobs"> | null,
  { client_id = job?.client_id ?? null, ...entry }: Entry,
) {
  await ctx.db.insert("activity", {
    owner,
    client_id,
    job_id: job?._id ?? null,
    invoice_id: entry.invoice_id ?? null,
    estimate_id: entry.estimate_id ?? null,
    kind: entry.kind,
    title: entry.title,
    detail: entry.detail ?? "",
  });
  // "Last contact" on the client list: only things said or sent, not payments.
  if (client_id && (entry.kind === "note" || entry.kind === "email")) {
    await ctx.db.patch(client_id, { last_contact: Date.now() });
  }
}
