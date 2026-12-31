import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { requireJob, requireOwner } from "./lib/access";
import { record } from "./lib/activity";
import { checkText } from "./lib/billing";
import { requireOwned } from "./lib/owned";
import { checkLength } from "./lib/text";

const checkNote = (text: string) => checkLength(checkText(text, "note").trim(), "note", 5000);

/** A note belongs to a job (and so to its client), or to a client alone. */
export const add = mutation({
  args: { jobId: v.optional(v.id("jobs")), clientId: v.optional(v.id("clients")), text: v.string() },
  returns: v.null(),
  handler: async (ctx, { jobId, clientId, text }) => {
    const owner = await requireOwner(ctx);
    const entry = { kind: "note" as const, title: "Note", detail: checkNote(text) };
    if (jobId) await record(ctx, owner, await requireJob(ctx, jobId), entry);
    else if (clientId) {
      const client = await requireOwned(ctx, "clients", clientId);
      await record(ctx, owner, null, { ...entry, client_id: client._id });
    } else throw new ConvexError("Choose a job or client for this note.");
    return null;
  },
});

/** Only notes can go. The rest of the history is a record of what happened. */
export const remove = mutation({
  args: { activityId: v.id("activity") },
  returns: v.null(),
  handler: async (ctx, { activityId }) => {
    const entry = await requireOwned(ctx, "activity", activityId);
    if (entry.kind !== "note") throw new ConvexError("Only notes can be deleted.");
    await ctx.db.delete(entry._id);
    return null;
  },
});
