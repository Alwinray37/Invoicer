import type { MutationCtx } from "../_generated/server";

const BATCH = 500; // one mutation can only touch so many documents

/**
 * Deletes up to a batch of everything an account owns. Returns true once
 * nothing is left. A new table has to be added here: a test checks.
 */
export async function eraseSome(ctx: MutationCtx, owner: string, batch = BATCH) {
  const { db } = ctx;
  let left = batch;

  /** Deletes what `find` returns. False when the batch ran out first. */
  async function clear(
    find: (limit: number) => Promise<{ _id: Parameters<typeof db.delete>[0] }[]>,
  ) {
    const docs = await find(left);
    for (const doc of docs) await db.delete(doc._id);
    left -= docs.length;
    return left > 0;
  }

  // What hangs off a job goes before the job, or nothing would lead to it.
  while (true) {
    const job = await db
      .query("jobs")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .first();
    if (!job) break;
    while (true) {
      const invoice = await db
        .query("invoices")
        .withIndex("by_job_id", (q) => q.eq("job_id", job._id))
        .first();
      if (!invoice) break;
      const payments = db
        .query("payments")
        .withIndex("by_invoice_id_and_date", (q) => q.eq("invoice_id", invoice._id));
      if (!(await clear((n) => payments.take(n)))) return false;
      if (!(await clear(async () => [invoice]))) return false;
    }
    const items = db
      .query("work_items")
      .withIndex("by_job_id_and_date", (q) => q.eq("job_id", job._id));
    if (!(await clear((n) => items.take(n)))) return false;
    if (!(await clear(async () => [job]))) return false;
  }

  const rest = [
    db.query("estimates").withIndex("by_owner", (q) => q.eq("owner", owner)),
    db.query("clients").withIndex("by_owner", (q) => q.eq("owner", owner)),
    db.query("todos").withIndex("by_owner_and_done", (q) => q.eq("owner", owner)),
    db.query("activity").withIndex("by_owner", (q) => q.eq("owner", owner)),
    db.query("emails").withIndex("by_owner", (q) => q.eq("owner", owner)),
    db.query("devices").withIndex("by_owner", (q) => q.eq("owner", owner)),
    db.query("suspensions").withIndex("by_owner", (q) => q.eq("owner", owner)),
  ];
  for (const rows of rest) {
    if (!(await clear((n) => rows.take(n)))) return false;
  }
  const settings = db.query("settings").withIndex("by_owner", (q) => q.eq("owner", owner));
  return await clear(async (n) => {
    const rows = await settings.take(n);
    // The logo is a file, which nothing would lead to once the row is gone.
    for (const { logo } of rows) if (logo) await ctx.storage.delete(logo);
    return rows;
  });
}
