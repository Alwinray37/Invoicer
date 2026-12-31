import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { requireOwner } from "./access";

type OwnedTable = "clients" | "estimates" | "todos" | "activity";

/** Like `findOwnedJob`, for the other tables that store their owner directly. */
export async function findOwned<T extends OwnedTable>(
  ctx: QueryCtx | MutationCtx,
  table: T,
  id: Id<T>,
): Promise<Doc<T> | null> {
  const owner = await requireOwner(ctx);
  const doc = (await ctx.db.get(table, id)) as Doc<T> | null;
  return doc && doc.owner === owner ? doc : null;
}

const LABELS = { clients: "Client", estimates: "Estimate", todos: "To-do", activity: "Note" };

export async function requireOwned<T extends OwnedTable>(ctx: MutationCtx, table: T, id: Id<T>) {
  const doc = await findOwned(ctx, table, id);
  if (!doc) throw new ConvexError(`${LABELS[table]} not found.`);
  return doc;
}
