import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { lookFields } from "./lib/look";

export const billingType = v.union(v.literal("hourly"), v.literal("flat"));

export const invoiceStatus = v.union(
  v.literal("unpaid"),
  v.literal("partial"),
  v.literal("paid"),
  v.literal("void"),
  // Saved but not sent. Its work items are held for it, so they can't be billed twice.
  v.literal("draft"),
);

export const jobStatus = v.union(
  v.literal("lead"),
  v.literal("quoted"),
  v.literal("active"),
  v.literal("done"),
  v.literal("archived"),
);

export const estimateStatus = v.union(v.literal("draft"), v.literal("sent"), v.literal("accepted"));

export const activityKind = v.union(
  v.literal("note"),
  v.literal("email"),
  v.literal("opened"),
  v.literal("payment"),
  v.literal("estimate"),
  v.literal("invoice"),
);

// A copy of a work item as it stood when its invoice was voided.
const voidedItem = v.object({
  item_id: v.id("work_items"),
  description: v.string(),
  date: v.string(),
  hours: v.number(),
  amount: v.number(),
  rate: v.optional(v.number()),
});

// Field names match the old Supabase columns. Convex adds `_id` and
// `_creationTime` to every document. Dates are "YYYY-MM-DD" strings.
//
// Fields added after launch are optional, because older and imported rows don't
// have them. `convex/lib/defaults.ts` says what a missing one means.
export default defineSchema({
  jobs: defineTable({
    // Clerk identity (`tokenIdentifier`) of the user who owns the job. Work
    // items, invoices, and payments are owned through their job.
    owner: v.string(),
    name: v.string(),
    client_name: v.string(),
    client_email: v.string(),
    client_address: v.string(),
    billing_type: billingType,
    hourly_rate: v.number(),
    currency: v.string(),
    // Missing until `account.prepare` has matched the job to a client. The
    // client_* fields above are a copy, kept in step by `clients.update`.
    client_id: v.optional(v.id("clients")),
    status: v.optional(jobStatus),
    due_date: v.optional(v.string()),
    done_date: v.optional(v.string()),
    // The agreed price. Hours are only known for hourly estimates.
    estimate_amount: v.optional(v.number()),
    estimate_hours: v.optional(v.number()),
  })
    .index("by_owner", ["owner"])
    .index("by_owner_and_client_id", ["owner", "client_id"]),

  clients: defineTable({
    owner: v.string(),
    name: v.string(),
    contact_name: v.string(),
    email: v.string(),
    phone: v.string(),
    address: v.string(),
    // null means "use the default from Settings".
    hourly_rate: v.union(v.number(), v.null()),
    terms_days: v.union(v.number(), v.null()),
    last_contact: v.union(v.number(), v.null()), // ms timestamp
  }).index("by_owner", ["owner"]),

  work_items: defineTable({
    job_id: v.id("jobs"),
    description: v.string(),
    date: v.string(),
    hours: v.number(),
    amount: v.number(),
    // The hourly rate `amount` was worked out from. Missing on typed amounts
    // and on items saved before this field existed.
    rate: v.optional(v.number()),
    // null until the item is billed. This replaces the old `invoiced` flag.
    invoice_id: v.union(v.id("invoices"), v.null()),
  })
    .index("by_job_id_and_date", ["job_id", "date"])
    .index("by_job_id_and_invoice_id", ["job_id", "invoice_id"])
    .index("by_invoice_id_and_date", ["invoice_id", "date"]),

  invoices: defineTable({
    job_id: v.id("jobs"),
    invoice_number: v.string(),
    issued_date: v.string(),
    due_date: v.string(),
    total_hours: v.union(v.number(), v.null()),
    total_amount: v.number(),
    status: invoiceStatus,
    notes: v.string(),
    payable_to: v.string(),
    payable_details: v.string(),
    // Voiding frees the work items to be billed again, so the invoice keeps its
    // own copy. Missing on invoices voided before this field existed.
    voided_items: v.optional(v.array(voidedItem)),
    sent_at: v.optional(v.number()),
    // Secret in the link clients open. Missing until a link is made.
    share_token: v.optional(v.string()),
    last_reminder: v.optional(v.string()), // date of the last automatic reminder
  })
    .index("by_job_id", ["job_id"])
    .index("by_share_token", ["share_token"]),

  payments: defineTable({
    invoice_id: v.id("invoices"),
    amount: v.number(),
    date: v.string(),
    note: v.string(),
  }).index("by_invoice_id_and_date", ["invoice_id", "date"]),

  estimates: defineTable({
    owner: v.string(),
    job_id: v.id("jobs"),
    estimate_number: v.string(),
    items: v.array(v.object({ description: v.string(), amount: v.number() })),
    total_amount: v.number(),
    good_until: v.string(),
    terms: v.string(),
    status: estimateStatus,
    sent_at: v.optional(v.number()),
    accepted_date: v.optional(v.string()),
    share_token: v.optional(v.string()),
  })
    .index("by_owner", ["owner"])
    .index("by_job_id", ["job_id"])
    .index("by_share_token", ["share_token"]),

  todos: defineTable({
    owner: v.string(),
    job_id: v.union(v.id("jobs"), v.null()),
    text: v.string(),
    due_date: v.string(), // "" when there is no date
    done: v.boolean(),
  })
    .index("by_owner_and_done", ["owner", "done"])
    .index("by_job_id", ["job_id"]),

  // Notes and contact history, shown on the job, client, invoice and estimate.
  activity: defineTable({
    owner: v.string(),
    client_id: v.union(v.id("clients"), v.null()),
    job_id: v.union(v.id("jobs"), v.null()),
    invoice_id: v.union(v.id("invoices"), v.null()),
    estimate_id: v.union(v.id("estimates"), v.null()),
    kind: activityKind,
    title: v.string(),
    detail: v.string(),
    // Only for "opened": how often, and when last.
    count: v.optional(v.number()),
    last_at: v.optional(v.number()),
  })
    .index("by_owner", ["owner"])
    .index("by_job_id", ["job_id"])
    .index("by_client_id", ["client_id"])
    .index("by_invoice_id_and_kind", ["invoice_id", "kind"])
    .index("by_estimate_id_and_kind", ["estimate_id", "kind"]),

  // One row per user. No row yet means the defaults in lib/defaults.ts.
  settings: defineTable({
    owner: v.string(),
    business_name: v.string(),
    email: v.string(),
    address: v.string(),
    payment_details: v.string(),
    terms_days: v.number(),
    next_invoice_number: v.string(),
    next_estimate_number: v.string(),
    currency: v.string(),
    billing_type: billingType,
    hourly_rate: v.number(),
    remind_on_due: v.boolean(),
    remind_weekly: v.boolean(),
    notify_opened: v.boolean(),
    // Set on their own screens, not by `account.saveSettings`.
    look: v.optional(lookFields),
    logo: v.optional(v.id("_storage")),
    push_opened: v.optional(v.boolean()),
    push_morning: v.optional(v.boolean()),
  }).index("by_owner", ["owner"]),

  // Phones and browsers that asked for notifications.
  devices: defineTable({
    owner: v.string(),
    name: v.string(), // "iPhone", "Chrome on Mac"
    endpoint: v.string(), // the browser maker's address for this device
    p256dh: v.string(),
    auth: v.string(),
  })
    .index("by_owner", ["owner"])
    .index("by_endpoint", ["endpoint"]),

  // One row per suspended account, so that nothing automatic is sent for it.
  suspensions: defineTable({ owner: v.string() }).index("by_owner", ["owner"]),

  // Every email the app tried to send. Also what the daily limits count.
  emails: defineTable({
    owner: v.string(),
    to: v.string(),
    subject: v.string(),
    status: v.union(v.literal("sending"), v.literal("sent"), v.literal("failed")),
    error: v.string(),
  }).index("by_owner", ["owner"]),
});
