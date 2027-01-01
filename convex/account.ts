import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireOwner } from "./lib/access";
import { checkNumber, checkOptionalText, MAX_LINE, checkCurrency } from "./lib/billing";
import {
  jobInvoices,
  jobMoney,
  moneyValidator,
  ownedJobs,
  suggestNumber,
  unbilledItems,
} from "./lib/book";
import { isAdmin } from "./lib/admin";
import { canSendEmail } from "./lib/canSendEmail";
import { linkClients } from "./lib/clients";
import { docFields,
  findSettings,
  loadLook,
  loadSettings,
  patchSettings,
  settingsFields,
  statusOf,
 } from "./lib/defaults";
import { lookFields } from "./lib/look";
import { checkEmail } from "./lib/text";
import schema, { invoiceStatus, jobStatus } from "./schema";

const clientDoc = schema.tables.clients.validator.extend(docFields("clients"));
const todoDoc = schema.tables.todos.validator.extend(docFields("todos"));

/**
 * Everything the lists need: Today, Jobs, Clients and Invoices all read this one
 * live query, so moving between them is instant and they always agree.
 */
export const overview = query({
  args: {},
  returns: v.object({
    settings: settingsFields,
    look: lookFields.extend({ logo_url: v.string() }),
    can_email: v.boolean(),
    is_admin: v.boolean(),
    jobs: v.array(
      v.object({
        _id: v.id("jobs"),
        _creationTime: v.number(),
        name: v.string(),
        client_id: v.union(v.id("clients"), v.null()),
        client_name: v.string(),
        status: jobStatus,
        due_date: v.string(),
        done_date: v.string(),
        billing_type: schema.tables.jobs.validator.fields.billing_type,
        hourly_rate: v.number(),
        currency: v.string(),
        money: moneyValidator,
        estimate: v.union(
          v.null(),
          v.object({
            _id: v.id("estimates"),
            estimate_number: v.string(),
            status: schema.tables.estimates.validator.fields.status,
            total_amount: v.number(),
            sent_at: v.union(v.number(), v.null()),
          }),
        ),
      }),
    ),
    invoices: v.array(
      v.object({
        _id: v.id("invoices"),
        _creationTime: v.number(),
        job_id: v.id("jobs"),
        invoice_number: v.string(),
        issued_date: v.string(),
        due_date: v.string(),
        status: invoiceStatus,
        total_amount: v.number(),
        paid: v.number(),
      }),
    ),
    clients: v.array(clientDoc),
    todos: v.array(todoDoc),
  }),
  handler: async (ctx) => {
    const owner = await requireOwner(ctx);
    const [saved, look, jobs, estimates, clients, todos] = await Promise.all([
      loadSettings(ctx, owner),
      loadLook(ctx, owner),
      ownedJobs(ctx, owner),
      ctx.db
        .query("estimates")
        .withIndex("by_owner", (q) => q.eq("owner", owner))
        .collect(),
      ctx.db
        .query("clients")
        .withIndex("by_owner", (q) => q.eq("owner", owner))
        .collect(),
      ctx.db
        .query("todos")
        .withIndex("by_owner_and_done", (q) => q.eq("owner", owner).eq("done", false))
        .collect(),
    ]);
    const newestEstimate = new Map(estimates.map((e) => [e.job_id, e])); // last one wins

    const loaded = await Promise.all(
      jobs.map(async (job) => {
        const [invoices, items] = await Promise.all([
          jobInvoices(ctx, job),
          unbilledItems(ctx, job),
        ]);
        return { job, invoices, money: jobMoney(job, items, invoices) };
      }),
    );
    const invoices = loaded
      .flatMap((l) => l.invoices)
      .sort((a, b) => b._creationTime - a._creationTime);

    return {
      settings: {
        ...saved,
        next_invoice_number: suggestNumber(saved.next_invoice_number, invoices),
        next_estimate_number: suggestNumber(
          saved.next_estimate_number,
          estimates.reverse().map((e) => ({ invoice_number: e.estimate_number })),
          "201",
        ),
      },
      look,
      can_email: canSendEmail(owner),
      is_admin: isAdmin(owner),
      jobs: loaded.map(({ job, money }) => {
        const estimate = newestEstimate.get(job._id);
        return {
          _id: job._id,
          _creationTime: job._creationTime,
          name: job.name,
          client_id: job.client_id ?? null,
          client_name: job.client_name,
          status: statusOf(job),
          due_date: job.due_date ?? "",
          done_date: job.done_date ?? "",
          billing_type: job.billing_type,
          hourly_rate: job.hourly_rate,
          currency: job.currency,
          money,
          estimate: estimate
            ? {
                _id: estimate._id,
                estimate_number: estimate.estimate_number,
                status: estimate.status,
                total_amount: estimate.total_amount,
                sent_at: estimate.sent_at ?? null,
              }
            : null,
        };
      }),
      invoices: invoices.map((i) => ({
        _id: i._id,
        _creationTime: i._creationTime,
        job_id: i.job_id,
        invoice_number: i.invoice_number,
        issued_date: i.issued_date,
        due_date: i.due_date,
        status: i.status,
        total_amount: i.total_amount,
        paid: i.paid,
      })),
      clients: clients.sort((a, b) => a.name.localeCompare(b.name)),
      todos,
    };
  },
});

/**
 * Runs when the app opens. Gives a client record to jobs that don't have one:
 * jobs from before clients existed, and jobs imported later. Safe to repeat.
 */
export const prepare = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const owner = await requireOwner(ctx);
    await linkClients(ctx, owner);

    // Before Settings existed, payment details were typed on every invoice.
    // Start Settings off with the last ones used.
    if (!(await findSettings(ctx, owner))) {
      const invoices = (await Promise.all((await ownedJobs(ctx, owner)).map((j) => jobInvoices(ctx, j))))
        .flat()
        .sort((a, b) => b._creationTime - a._creationTime);
      const last = invoices.find((invoice) => invoice.payable_to || invoice.payable_details);
      if (last) {
        await ctx.db.insert("settings", {
          ...(await loadSettings(ctx, owner)),
          owner,
          business_name: last.payable_to,
          payment_details: last.payable_details,
        });
      }
    }
    return null;
  },
});

export const saveSettings = mutation({
  args: settingsFields.fields,
  returns: v.null(),
  handler: async (ctx, args) => {
    const owner = await requireOwner(ctx);
    if (!Number.isInteger(args.terms_days) || args.terms_days < 0 || args.terms_days > 365) {
      throw new ConvexError("Please enter valid payment terms.");
    }
    checkCurrency(args.currency);
    const settings = {
      ...args,
      business_name: checkOptionalText(args.business_name.trim(), "business name", MAX_LINE),
      email: args.email.trim() && checkEmail(args.email),
      address: checkOptionalText(args.address, "address", 1000),
      payment_details: checkOptionalText(args.payment_details, "payment details", 2000),
      next_invoice_number: checkOptionalText(args.next_invoice_number.trim(), "invoice number", 50),
      next_estimate_number: checkOptionalText(
        args.next_estimate_number.trim(),
        "estimate number",
        50,
      ),
      hourly_rate: checkNumber(args.hourly_rate, "rate"),
    };
    await patchSettings(ctx, owner, settings);
    return null;
  },
});
