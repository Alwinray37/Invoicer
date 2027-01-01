import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
  env,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { requireOwner } from "./lib/access";
import { isOpen, jobInvoices, ownedJobs } from "./lib/book";
import { findSettings, patchSettings } from "./lib/defaults";
import { isSuspended } from "./lib/suspended";

const MAX_DEVICES = 10; // for each account

// The server sends to the address a browser gives us, so only the browser
// makers' own push services are allowed. Anything else could point anywhere.
const PUSH_SERVICES = [
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  ".push.apple.com",
  ".notify.windows.com",
];

export function isPushService(endpoint: string) {
  if (endpoint.length > 1000 || !URL.canParse(endpoint)) return false;
  const { protocol, hostname, port, username, password } = new URL(endpoint);
  return (
    protocol === "https:" &&
    !port &&
    !username &&
    !password &&
    PUSH_SERVICES.some((s) => (s.startsWith(".") ? hostname.endsWith(s) : hostname === s))
  );
}

export const isReady = () => Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);

const devicesOf = (ctx: QueryCtx | MutationCtx, owner: string) =>
  ctx.db
    .query("devices")
    .withIndex("by_owner", (q) => q.eq("owner", owner))
    .collect();

const findDevice = (ctx: QueryCtx | MutationCtx, endpoint: string) =>
  ctx.db
    .query("devices")
    .withIndex("by_endpoint", (q) => q.eq("endpoint", endpoint))
    .unique();

/** `public_key` is "" until notifications have been set up on the server. */
export const status = query({
  args: {},
  returns: v.object({
    public_key: v.string(),
    opened: v.boolean(),
    morning: v.boolean(),
    devices: v.array(v.object({ _id: v.id("devices"), name: v.string(), endpoint: v.string() })),
  }),
  handler: async (ctx) => {
    const owner = await requireOwner(ctx);
    const settings = await findSettings(ctx, owner);
    return {
      public_key: isReady() ? env.VAPID_PUBLIC_KEY! : "",
      // On unless switched off: a device only gets any after asking for them.
      opened: settings?.push_opened ?? true,
      morning: settings?.push_morning ?? true,
      devices: (await devicesOf(ctx, owner)).map(({ _id, name, endpoint }) => ({
        _id,
        name,
        endpoint,
      })),
    };
  },
});

export const choose = mutation({
  args: { opened: v.boolean(), morning: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { opened, morning }) => {
    const owner = await requireOwner(ctx);
    await patchSettings(ctx, owner, { push_opened: opened, push_morning: morning });
    return null;
  },
});

export const addDevice = mutation({
  args: { name: v.string(), endpoint: v.string(), p256dh: v.string(), auth: v.string() },
  returns: v.null(),
  handler: async (ctx, { name, endpoint, p256dh, auth }) => {
    const owner = await requireOwner(ctx);
    const validKeys = /^[\w-]{87}=?$/.test(p256dh) && /^[\w-]{22}(==)?$/.test(auth);
    if (!isPushService(endpoint) || !validKeys) {
      throw new ConvexError("This browser's notifications aren't supported.");
    }
    const device = { owner, name: name.trim().slice(0, 60) || "Device", endpoint, p256dh, auth };
    // The same phone, perhaps after someone else signed in on it.
    const known = await findDevice(ctx, endpoint);
    if (known) {
      await ctx.db.patch(known._id, device);
      return null;
    }
    const mine = await devicesOf(ctx, owner);
    for (const old of mine.slice(0, Math.max(mine.length - MAX_DEVICES + 1, 0))) {
      await ctx.db.delete(old._id);
    }
    await ctx.db.insert("devices", device);
    return null;
  },
});

export const removeDevice = mutation({
  args: { endpoint: v.string() },
  returns: v.null(),
  handler: async (ctx, { endpoint }) => {
    const owner = await requireOwner(ctx);
    const device = await findDevice(ctx, endpoint);
    if (device?.owner === owner) await ctx.db.delete(device._id);
    return null;
  },
});

/** Only reaches the user's own devices. */
export const test = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const owner = await requireOwner(ctx);
    if (!isReady()) throw new ConvexError("Notifications aren't set up yet.");
    await ctx.scheduler.runAfter(0, internal.pushSend.send, {
      owner,
      title: "Notifications are on",
      body: "You'll hear when a client opens an invoice.",
      path: "/",
      tag: "test",
    });
    return null;
  },
});

/** Called when a client opens an invoice or estimate for the first time. */
export async function pushOpened(
  ctx: MutationCtx,
  job: Doc<"jobs">,
  doc: Doc<"invoices"> | Doc<"estimates">,
) {
  if (!isReady() || (await findSettings(ctx, job.owner))?.push_opened === false) return;
  const name =
    "invoice_number" in doc ? `invoice ${doc.invoice_number}` : `estimate ${doc.estimate_number}`;
  await ctx.scheduler.runAfter(0, internal.pushSend.send, {
    owner: job.owner,
    title: `${job.client_name || "Your client"} opened ${name}`,
    body: job.name,
    path: `${"invoice_number" in doc ? "/invoices" : "/estimates"}/${doc._id}`,
    tag: doc._id,
  });
}

/** Starts a check for each account with a device. */
export const morning = internalMutation({
  args: { today: v.optional(v.string()) }, // only tests pass a date
  returns: v.number(),
  handler: async (ctx, args) => {
    if (!isReady()) return 0;
    const today = args.today ?? new Date().toISOString().slice(0, 10);
    const owners = new Set<string>();
    for await (const { owner } of ctx.db.query("devices")) owners.add(owner);
    for (const owner of owners) {
      await ctx.scheduler.runAfter(0, internal.push.morningFor, { owner, today });
    }
    return owners.size;
  },
});

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

/** One notification about the day, and none when there is nothing to say. */
export const morningFor = internalMutation({
  args: { owner: v.string(), today: v.string() },
  returns: v.null(),
  handler: async (ctx, { owner, today }) => {
    if ((await findSettings(ctx, owner))?.push_morning === false) return null;
    const invoices = (
      await Promise.all((await ownedJobs(ctx, owner)).map((job) => jobInvoices(ctx, job)))
    )
      .flat()
      .filter((invoice) => isOpen(invoice) && invoice.due_date);
    const due = invoices.filter((i) => i.due_date === today).length;
    const overdue = invoices.filter((i) => i.due_date < today).length;
    const todos = (
      await ctx.db
        .query("todos")
        .withIndex("by_owner_and_done", (q) => q.eq("owner", owner).eq("done", false))
        .collect()
    ).filter((todo) => todo.due_date && todo.due_date <= today).length;
    const parts = [
      todos && count(todos, "to-do"),
      due && `${count(due, "invoice")} due today`,
      overdue && `${count(overdue, "invoice")} overdue`,
    ].filter(Boolean);
    if (parts.length === 0) return null;
    await ctx.scheduler.runAfter(0, internal.pushSend.send, {
      owner,
      title: "Today",
      body: parts.join(", "),
      path: "/",
      tag: "morning",
    });
    return null;
  },
});

export const targets = internalQuery({
  args: { owner: v.string() },
  returns: v.array(v.object({ endpoint: v.string(), p256dh: v.string(), auth: v.string() })),
  handler: async (ctx, { owner }) => {
    // Everything that is sent passes here, so this stops all of it.
    if (await isSuspended(ctx, owner)) return [];
    const devices = await devicesOf(ctx, owner);
    return devices.map(({ endpoint, p256dh, auth }) => ({ endpoint, p256dh, auth }));
  },
});

/** The browser maker says this device no longer wants notifications. */
export const forget = internalMutation({
  args: { endpoint: v.string() },
  returns: v.null(),
  handler: async (ctx, { endpoint }) => {
    const device = await findDevice(ctx, endpoint);
    if (device) await ctx.db.delete(device._id);
    return null;
  },
});
