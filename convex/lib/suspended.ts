import type { MutationCtx, QueryCtx } from "../_generated/server";

const find = (ctx: QueryCtx | MutationCtx, owner: string) =>
  ctx.db
    .query("suspensions")
    .withIndex("by_owner", (q) => q.eq("owner", owner))
    .first();

/** Clerk keeps a suspended user out. This is for what runs without them: check it
 * before anything automatic is sent on an account's behalf. */
export const isSuspended = async (ctx: QueryCtx | MutationCtx, owner: string) =>
  (await find(ctx, owner)) !== null;

export async function markSuspended(ctx: MutationCtx, owner: string, suspended: boolean) {
  const row = await find(ctx, owner);
  if (suspended && !row) await ctx.db.insert("suspensions", { owner });
  if (!suspended && row) await ctx.db.delete(row._id);
}
