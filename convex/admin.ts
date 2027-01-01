import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { action, env, internalMutation, query } from "./_generated/server";
import { isAdminId, ownerLike, requireAdmin } from "./lib/admin";
import { checkClerkId, clerk } from "./lib/clerk";
import { eraseSome } from "./lib/erase";
import { appUrl } from "./lib/share";
import { markSuspended } from "./lib/suspended";
import { checkEmail } from "./lib/text";

// The admin page: who has an account, and who may get one.
//
// Nothing here may return what people save in Invoicer: no clients, jobs,
// invoices, amounts, payment details, notes, or who they email. Accounts and
// invitations come from Clerk. From our own database it only counts emails.

const PAGE = 25;
const MAX_COUNTED = 100;
const MAX_EMAILS = 5000;

const userFields = v.object({
  id: v.string(),
  name: v.string(),
  email: v.string(),
  created_at: v.number(),
  last_active_at: v.union(v.number(), v.null()),
  suspended: v.boolean(),
  admin: v.boolean(),
});
const invitationFields = v.object({
  id: v.string(),
  email: v.string(),
  created_at: v.number(),
  url: v.string(), // opens an account for that email, so only ever shown to an admin
});

// Picks fields one by one, so nothing else Clerk knows is passed on.
function toUser(user: any) {
  const emails: any[] = user.email_addresses ?? [];
  const main = emails.find((e) => e.id === user.primary_email_address_id) ?? emails[0];
  return {
    id: user.id as string,
    name: [user.first_name, user.last_name].filter(Boolean).join(" "),
    email: (main?.email_address ?? "") as string,
    created_at: user.created_at as number,
    last_active_at: (user.last_active_at ?? user.last_sign_in_at ?? null) as number | null,
    suspended: Boolean(user.banned),
    admin: isAdminId(user.id),
  };
}
const toInvitation = (invitation: any) => ({
  id: invitation.id as string,
  email: invitation.email_address as string,
  created_at: invitation.created_at as number,
  url: (invitation.url ?? "") as string,
});

/** Whether the page can work, and how email has been doing. Counts only. */
export const health = query({
  args: { since: v.number() },
  returns: v.object({
    ready: v.boolean(),
    email_ready: v.boolean(),
    emails_sent: v.number(),
    emails_failed: v.number(),
  }),
  handler: async (ctx, { since }) => {
    await requireAdmin(ctx);
    const emails = await ctx.db
      .query("emails")
      .withIndex("by_creation_time", (q) => q.gte("_creationTime", since))
      .take(MAX_EMAILS);
    return {
      ready: Boolean(env.CLERK_SECRET_KEY),
      email_ready: Boolean(env.RESEND_API_KEY && env.EMAIL_FROM),
      emails_sent: emails.filter((e) => e.status === "sent").length,
      emails_failed: emails.filter((e) => e.status === "failed").length,
    };
  },
});

export const users = action({
  args: { search: v.string(), offset: v.number() },
  returns: v.object({ users: v.array(userFields), total: v.number() }),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const search = args.search.trim().slice(0, 200);
    const query = search ? { query: search } : undefined;
    const [list, count] = await Promise.all([
      clerk("GET", "/users", {
        query: {
          ...query,
          limit: PAGE,
          offset: Math.max(0, Math.floor(args.offset)),
          order_by: "-created_at",
        },
      }),
      clerk("GET", "/users/count", { query }),
    ]);
    return { users: list.map(toUser), total: count.total_count };
  },
});

/** How many accounts there are, and how many were used since a date (100 at most). */
export const activity = action({
  args: { since: v.number() },
  returns: v.object({ accounts: v.number(), active: v.number() }),
  handler: async (ctx, { since }) => {
    await requireAdmin(ctx);
    const [count, active] = await Promise.all([
      clerk("GET", "/users/count"),
      clerk("GET", "/users", { query: { last_active_at_after: since, limit: MAX_COUNTED } }),
    ]);
    return { accounts: count.total_count, active: active.length };
  },
});

export const invitations = action({
  args: {},
  returns: v.array(invitationFields),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const list = await clerk("GET", "/invitations", {
      query: { status: "pending", limit: 100, paginated: "true" },
    });
    return list.data.map(toInvitation);
  },
});

/** Invites one person. The link in the answer works whether or not it is emailed. */
export const invite = action({
  args: { email: v.string(), send: v.boolean() },
  returns: invitationFields,
  handler: async (ctx, { email, send }) => {
    await requireAdmin(ctx);
    const invitation = await clerk("POST", "/invitations", {
      body: {
        email_address: checkEmail(email),
        notify: send,
        redirect_url: `${appUrl()}/auth/new`,
      },
    });
    return toInvitation(invitation);
  },
});

export const cancelInvitation = action({
  args: { id: v.string() },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    await clerk("POST", `/invitations/${checkClerkId(id, "inv")}/revoke`);
    return null;
  },
});

/** Admins can't lock out or delete themselves, or each other, from the page. */
function checkTarget(id: string) {
  if (isAdminId(checkClerkId(id, "user"))) throw new ConvexError("That account is an admin.");
  return id;
}

/** Suspending keeps someone out and stops their automatic emails. Records stay. */
export const setSuspended = action({
  args: { id: v.string(), suspended: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { id, suspended }) => {
    const admin = await requireAdmin(ctx);
    await clerk("POST", `/users/${checkTarget(id)}/${suspended ? "ban" : "unban"}`);
    await ctx.runMutation(internal.admin.saveSuspended, { owner: ownerLike(admin, id), suspended });
    return null;
  },
});

export const saveSuspended = internalMutation({
  args: { owner: v.string(), suspended: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { owner, suspended }) => {
    await markSuspended(ctx, owner, suspended);
    return null;
  },
});

/** Deletes an account and everything in it, for good. */
export const removeUser = action({
  args: { id: v.string() },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const admin = await requireAdmin(ctx);
    // Clerk first: if it refuses, nothing has changed. Someone already gone is
    // fine, so that trying again after a lost answer still erases the records.
    await clerk("DELETE", `/users/${checkTarget(id)}`, { missing: null });
    await ctx.runMutation(internal.admin.startErase, { owner: ownerLike(admin, id) });
    return null;
  },
});

export const startErase = internalMutation({
  args: { owner: v.string() },
  returns: v.null(),
  handler: async (ctx, { owner }) => {
    await ctx.scheduler.runAfter(0, internal.admin.erase, { owner });
    // A page that was open can keep saving until its sign-in token runs out.
    await ctx.scheduler.runAfter(10 * 60_000, internal.admin.erase, { owner });
    return null;
  },
});

export const erase = internalMutation({
  args: { owner: v.string() },
  returns: v.null(),
  handler: async (ctx, { owner }) => {
    if (!(await eraseSome(ctx, owner))) {
      await ctx.scheduler.runAfter(0, internal.admin.erase, { owner });
    }
    return null;
  },
});
