import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireOwner } from "./lib/access";
import { checkClient, insertClient } from "./lib/clients";
import { docFields } from "./lib/defaults";
import { findOwned, requireOwned } from "./lib/owned";
import schema from "./schema";

const clientFields = {
  name: v.string(),
  contact_name: v.string(),
  email: v.string(),
  phone: v.string(),
  address: v.string(),
  hourly_rate: v.union(v.number(), v.null()),
  terms_days: v.union(v.number(), v.null()),
};

/** The parts of the client page that the overview doesn't already hold. */
export const history = query({
  // A plain string because it comes from the URL. A malformed id returns null.
  args: { clientId: v.string() },
  returns: v.union(
    v.null(),
    v.array(schema.tables.activity.validator.extend(docFields("activity"))),
  ),
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("clients", args.clientId);
    const client = id && (await findOwned(ctx, "clients", id));
    if (!client) return null;
    return await ctx.db
      .query("activity")
      .withIndex("by_client_id", (q) => q.eq("client_id", client._id))
      .order("desc")
      .take(30);
  },
});

export const create = mutation({
  args: clientFields,
  returns: v.id("clients"),
  handler: async (ctx, args) => insertClient(ctx, await requireOwner(ctx), args),
});

/** Saves the client and refreshes the copy of their details on each job. */
export const update = mutation({
  args: { clientId: v.id("clients"), ...clientFields },
  returns: v.null(),
  handler: async (ctx, { clientId, ...input }) => {
    const client = await requireOwned(ctx, "clients", clientId);
    const fields = checkClient(input);
    await ctx.db.patch(client._id, fields);
    const jobs = await ctx.db
      .query("jobs")
      .withIndex("by_owner_and_client_id", (q) =>
        q.eq("owner", client.owner).eq("client_id", client._id),
      )
      .collect();
    for (const job of jobs) {
      await ctx.db.patch(job._id, {
        client_name: fields.name,
        client_email: fields.email,
        client_address: fields.address,
      });
    }
    return null;
  },
});

/** Only clients without jobs, so no invoice ever loses who it was for. */
export const remove = mutation({
  args: { clientId: v.id("clients") },
  returns: v.null(),
  handler: async (ctx, { clientId }) => {
    const client = await requireOwned(ctx, "clients", clientId);
    const job = await ctx.db
      .query("jobs")
      .withIndex("by_owner_and_client_id", (q) =>
        q.eq("owner", client.owner).eq("client_id", client._id),
      )
      .first();
    if (job) throw new ConvexError("This client has jobs, so it can't be deleted.");
    const activity = await ctx.db
      .query("activity")
      .withIndex("by_client_id", (q) => q.eq("client_id", client._id))
      .collect();
    for (const entry of activity) await ctx.db.delete(entry._id);
    await ctx.db.delete(client._id);
    return null;
  },
});
