import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const billingType = v.union(v.literal("hourly"), v.literal("flat"));

export const invoiceStatus = v.union(
  v.literal("unpaid"),
  v.literal("partial"),
  v.literal("paid"),
  v.literal("void"),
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
  }).index("by_job_id", ["job_id"]),

  payments: defineTable({
    invoice_id: v.id("invoices"),
    amount: v.number(),
    date: v.string(),
    note: v.string(),
  }).index("by_invoice_id_and_date", ["invoice_id", "date"]),
});
