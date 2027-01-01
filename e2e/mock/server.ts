import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import { api } from "../../convex/_generated/api";
import schema from "../../convex/schema";

// The real backend functions, run in memory by convex-test. Each browser test
// has an account of its own, so tests can run side by side.

const modules = import.meta.glob(["/convex/**/*.*s", "!/convex/**/*.test*.ts"]);
const ISSUER = "https://test.clerk.accounts.dev";

export const day = (offset: number) => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return date.toLocaleDateString("en-CA");
};

async function start(empty: boolean) {
  const t = convexTest(schema, modules);
  const user = t.withIdentity({ issuer: ISSUER, subject: "one", tokenIdentifier: `${ISSUER}|one` });
  return { t, user, ids: empty ? {} : await fill(user) };
}
type User = Awaited<ReturnType<typeof start>>["user"];

/** Made-up clients, jobs and invoices. */
async function fill(user: User) {
  const business = { payable_to: "Sample Studio", payable_details: "Sample Bank, account 123" };
  await user.mutation(api.account.saveSettings, {
    business_name: business.payable_to,
    email: "hello@studio.example",
    address: "1 Main Street",
    payment_details: business.payable_details,
    terms_days: 14,
    next_invoice_number: "",
    next_estimate_number: "",
    currency: "USD",
    billing_type: "hourly",
    hourly_rate: 95,
    remind_on_due: false,
    remind_weekly: false,
    notify_opened: false,
  });
  const client = (name: string, contact_name: string, email: string, phone: string) =>
    user.mutation(api.clients.create, {
      name,
      contact_name,
      email,
      phone,
      address: "18 Wharf Road, Suite 2",
      hourly_rate: null,
      terms_days: null,
    });
  const harbor = await client("Harbor Dental", "Priya Nair", "priya@harbor.example", "(555) 010-0142");
  const north = await client("Northside Bakery", "Sam Ortiz", "sam@northside.example", "(555) 010-0199");
  const lumen = await client("Lumen Studio", "Jo Lindqvist", "jo@lumen.example", "");
  const tide = await client("Tidewater Yoga", "Ana Reyes", "ana@tidewater.example", "");

  const job = (
    name: string,
    clientId: typeof harbor,
    status: "lead" | "quoted" | "active" | "done",
    due_date: string,
    billing_type: "hourly" | "flat" = "hourly",
    hourly_rate = 95,
  ) =>
    user.mutation(api.jobs.create, {
      name,
      clientId,
      client_name: "",
      client_email: "",
      client_address: "",
      billing_type,
      hourly_rate,
      currency: "USD",
      status,
      due_date,
      note: "",
    });
  const web = await job("Website redesign", harbor, "active", day(15));
  await user.mutation(api.jobs.update, {
    jobId: web,
    clientId: harbor,
    name: "Website redesign",
    due_date: day(15),
    billing_type: "hourly",
    hourly_rate: 95,
    currency: "USD",
    estimate_amount: 6840,
    estimate_hours: 72,
  });
  const order = await job("Online ordering", north, "active", day(-2), "flat", 3200);
  const care = await job("Monthly site care", tide, "active", "", "hourly", 85);
  await job("Email newsletter setup", harbor, "lead", "");
  const booking = await job("Booking page", lumen, "quoted", "");
  const landing = await job("Holiday landing page", lumen, "done", "");

  const work = (jobId: typeof web, description: string, ago: number, hours: number, amount = 0) =>
    user.mutation(api.workItems.add, { jobId, description, date: day(-ago), hours, amount });
  const bill = async (
    jobId: typeof web,
    invoice_number: string,
    itemIds: Awaited<ReturnType<typeof work>>[],
    issued: number,
    due: number,
    draft = false,
  ) => {
    const invoiceId = await user.mutation(api.invoices.create, {
      jobId,
      itemIds,
      invoice_number,
      issued_date: day(issued),
      due_date: day(due),
      draft,
      notes: "",
      ...business,
    });
    if (!draft) await user.mutation(api.invoices.markSent, { invoiceId, kind: "invoice" });
    return invoiceId;
  };
  const pay = (invoiceId: Awaited<ReturnType<typeof bill>>, amount: number, ago: number) =>
    user.mutation(api.payments.add, { invoiceId, amount, date: day(-ago), note: "Bank transfer" });

  const first = [await work(web, "Planning and page list", 50, 8), await work(web, "Wireframes", 45, 16)];
  await pay(await bill(web, "1038", first, -35, -21), 2280, 22);
  const overdue = await bill(
    web,
    "1042",
    [
      await work(web, "Header, footer and menu", 17, 5),
      await work(web, "Home page build", 22, 8),
      await work(web, "Colors, type and buttons", 24, 7),
    ],
    -16,
    -2,
  );
  const partly = await bill(order, "1043", [await work(order, "Menu and ordering page", 20, 0, 1600)], -10, 4);
  await pay(partly, 400, 3);
  await pay(await bill(landing, "1039", [await work(landing, "Landing page", 30, 14.75)], -28, -14), 1401.25, 20);
  await work(web, "Service pages, layout for six treatments", 1, 4);
  await work(web, "Appointment form and confirmation email", 2, 6.5);
  await work(web, "Photo gallery", 4, 4);
  await work(care, "Updates and backups", 3, 4);
  const draft = await bill(care, "1044", [await work(care, "Fix the class timetable", 8, 2.5)], 0, 14, true);

  const estimate = await user.mutation(api.estimates.create, {
    jobId: booking,
    estimate_number: "207",
    items: [
      { description: "Design, with one round of changes", amount: 600 },
      { description: "Build the booking page", amount: 850 },
      { description: "Connect the calendar and test it", amount: 400 },
    ],
    good_until: day(30),
    terms: "Half is due at the start and half at the end.",
  });
  await user.mutation(api.estimates.markSent, { estimateId: estimate });

  const todo = (jobId: typeof web | null, text: string, due_date: string) =>
    user.mutation(api.todos.add, { jobId, text, due_date });
  await todo(web, "Call Priya about the overdue invoice", day(-1));
  await todo(order, "Send test order", day(0));
  await todo(null, "Renew the domain", day(1));
  await todo(web, "Collect staff photos", day(5));
  await todo(null, "Tidy the portfolio", "");
  await user.mutation(api.notes.add, { jobId: web, text: "Priya prefers calls in the morning." });
  const link = await user.action(api.share.link, { kind: "invoice", id: overdue });
  return { web, harbor, overdue, partly, draft, estimate, token: link.split("/").pop()! };
}

const accounts = new Map<string, ReturnType<typeof start>>();
export function account(name: string) {
  if (!accounts.has(name)) accounts.set(name, start(name.startsWith("empty")));
  return accounts.get(name)!;
}

type Call = { kind: "query" | "mutation" | "action"; name: string; args: any; visitor: boolean };
export async function call(who: string, { kind, name, args, visitor }: Call) {
  const { t, user } = await account(who);
  const run = (visitor ? t : user)[kind] as (ref: unknown, args: unknown) => Promise<unknown>;
  return run(makeFunctionReference(name), args);
}
