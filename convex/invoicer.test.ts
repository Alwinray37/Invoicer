/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { beforeEach, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const ISSUER = "https://test.clerk.accounts.dev";

const newJob = {
  name: "Website",
  client_name: "Acme",
  client_email: "",
  client_address: "",
  billing_type: "hourly" as const,
  hourly_rate: 33.33,
  currency: "USD",
};
const invoiceForm = {
  invoice_number: "INV-1",
  issued_date: "2026-12-30",
  due_date: "",
  payable_to: "Ray",
  payable_details: "",
  notes: "",
};

beforeEach(() => vi.stubEnv("CLERK_JWT_ISSUER_DOMAIN", ISSUER));

function setup() {
  const t = convexTest(schema, modules);
  const as = (id: string) =>
    t.withIdentity({ issuer: ISSUER, subject: id, tokenIdentifier: `${ISSUER}|${id}` });
  return { t, ray: as("user_ray"), other: as("user_other") };
}

async function setupInvoice() {
  const { t, ray, other } = setup();
  const jobId = await ray.mutation(api.jobs.create, newJob);
  const item = { jobId, description: "Build", date: "2026-12-01", hours: 1, amount: 0 };
  const a = await ray.mutation(api.workItems.add, item);
  const b = await ray.mutation(api.workItems.add, { ...item, hours: 2 });
  const invoiceId = await ray.mutation(api.invoices.create, {
    ...invoiceForm,
    jobId,
    itemIds: [a, b],
  });
  const load = async () => (await ray.query(api.invoices.get, { invoiceId }))!;
  return { t, ray, other, jobId, a, b, invoiceId, load };
}

test("signed-out visitors get nothing", async () => {
  const { t } = setup();
  await expect(t.query(api.jobs.list)).rejects.toThrow("sign in");
  await expect(t.mutation(api.jobs.create, newJob)).rejects.toThrow("sign in");
});

test("one user cannot read or change another user's data", async () => {
  const { ray, other, jobId, a, invoiceId } = await setupInvoice();
  const pay = { amount: 5, date: "2026-12-31", note: "" };
  const paymentId = await ray.mutation(api.payments.add, { invoiceId, ...pay });
  const item = { description: "x", date: "2026-12-01", hours: 1, amount: 1 };

  expect(await other.query(api.jobs.list)).toEqual([]);
  expect(await other.query(api.jobs.dashboard, { jobId })).toBeNull();
  expect(await other.query(api.invoices.get, { invoiceId })).toBeNull();

  const attempts = [
    other.mutation(api.jobs.updateSettings, { jobId, billing_type: "flat", hourly_rate: 1 }),
    other.mutation(api.workItems.add, { jobId, ...item }),
    other.mutation(api.workItems.update, { itemId: a, ...item }),
    other.mutation(api.workItems.remove, { itemId: a }),
    other.mutation(api.invoices.create, { jobId, itemIds: [a], ...invoiceForm }),
    other.mutation(api.invoices.voidInvoice, { invoiceId }),
    other.mutation(api.payments.add, { invoiceId, ...pay }),
    other.mutation(api.payments.update, { paymentId, ...pay }),
  ];
  for (const attempt of attempts) await expect(attempt).rejects.toThrow("not found");

  // Billing someone else's item on your own job must fail as well.
  const ownJob = await other.mutation(api.jobs.create, newJob);
  await expect(
    other.mutation(api.invoices.create, { jobId: ownJob, itemIds: [a], ...invoiceForm }),
  ).rejects.toThrow("not found");
});

test("a bad id in the URL is treated as not found", async () => {
  const { ray } = setup();
  expect(await ray.query(api.jobs.dashboard, { jobId: "nope" })).toBeNull();
  expect(await ray.query(api.invoices.get, { invoiceId: "nope" })).toBeNull();
});

test("invoice totals come from its items, to the cent", async () => {
  const { load } = await setupInvoice();
  const { invoice, workItems } = await load();
  expect(workItems.map((i) => i.amount)).toEqual([33.33, 66.66]);
  expect(invoice).toMatchObject({ total_hours: 3, total_amount: 99.99, status: "unpaid" });
});

test("payments move the status from unpaid to partial to paid", async () => {
  const { ray, invoiceId, load } = await setupInvoice();
  const pay = (amount: number) =>
    ray.mutation(api.payments.add, { invoiceId, amount, date: "2026-12-31", note: "" });
  await pay(33.33);
  await pay(33.33);
  expect((await load()).invoice.status).toBe("partial");
  const last = await pay(33.33);
  expect((await load()).invoice.status).toBe("paid");
  await ray.mutation(api.payments.update, {
    paymentId: last,
    amount: 1,
    date: "2026-12-31",
    note: "",
  });
  expect((await load()).invoice.status).toBe("partial");
  await expect(pay(-5)).rejects.toThrow("valid payment amount");
});

test("editing a billed item updates the invoice total and status", async () => {
  const { ray, invoiceId, a, load } = await setupInvoice();
  await ray.mutation(api.payments.add, {
    invoiceId,
    amount: 99.99,
    date: "2026-12-31",
    note: "",
  });
  await ray.mutation(api.workItems.update, {
    itemId: a,
    description: "Build",
    date: "2026-12-01",
    hours: 2,
    amount: 0,
  });
  expect((await load()).invoice).toMatchObject({
    total_hours: 4,
    total_amount: 133.32,
    status: "partial",
  });
});

test("billed items cannot be billed twice or deleted, until the invoice is voided", async () => {
  const { ray, jobId, a, invoiceId, load } = await setupInvoice();
  const again = () => ray.mutation(api.invoices.create, { jobId, itemIds: [a], ...invoiceForm });
  await expect(again()).rejects.toThrow("already on an invoice");
  await expect(ray.mutation(api.workItems.remove, { itemId: a })).rejects.toThrow("on an invoice");

  await ray.mutation(api.invoices.voidInvoice, { invoiceId });
  expect((await load()).invoice.status).toBe("void");
  await expect(
    ray.mutation(api.payments.add, { invoiceId, amount: 1, date: "2026-12-31", note: "" }),
  ).rejects.toThrow("Void");
  await again();
});

test("flat-fee jobs use the typed amount and have no hours total", async () => {
  const { ray } = setup();
  const jobId = await ray.mutation(api.jobs.create, { ...newJob, billing_type: "flat" });
  const item = { jobId, description: "Logo", date: "2026-12-01", hours: 3, amount: 250 };
  const id = await ray.mutation(api.workItems.add, item);
  const invoiceId = await ray.mutation(api.invoices.create, {
    jobId,
    itemIds: [id],
    ...invoiceForm,
  });
  const { invoice } = (await ray.query(api.invoices.get, { invoiceId }))!;
  expect(invoice).toMatchObject({ total_hours: null, total_amount: 250 });
});

test("the Supabase import keeps links and order, and runs only once", async () => {
  const { t, ray, other } = setup();
  const blankJob = { client_name: null, client_email: null, client_address: null };
  const data = {
    clerkUserId: "user_ray",
    jobs: [
      { id: "j1", name: "Old", ...blankJob, billing_type: null, hourly_rate: 20, currency: null },
      { id: "j2", name: "New", ...blankJob, billing_type: "flat" as const, hourly_rate: 0, currency: "EUR" },
    ],
    invoices: [
      {
        id: "i1", job_id: "j1", invoice_number: "7", issued_date: "2026-01-05", due_date: null,
        total_hours: 2, total_amount: 40, status: "partial" as const, notes: null,
        payable_to: "Ray", payable_details: null,
      },
    ],
    work_items: [
      { job_id: "j1", description: "Billed", date: "2026-01-01", hours: 2, amount: null, invoice_id: "i1" },
      { job_id: "j1", description: "Open", date: "2026-01-02", hours: 1, amount: 20, invoice_id: null },
    ],
    payments: [{ invoice_id: "i1", amount: 10, date: "2026-01-06", note: null }],
  };
  await t.mutation(internal.importSupabase.run, data);

  const jobs = await ray.query(api.jobs.list);
  expect(jobs.map((j) => j.name)).toEqual(["New", "Old"]);
  expect(await other.query(api.jobs.list)).toEqual([]);

  const dashboard = (await ray.query(api.jobs.dashboard, { jobId: jobs[1]._id }))!;
  expect(dashboard.invoices).toMatchObject([{ total_amount: 40, status: "partial", paid: 10 }]);
  expect(dashboard.workItems).toMatchObject([
    { description: "Open", invoice_id: null },
    { description: "Billed", amount: 40, invoice_id: dashboard.invoices[0]._id },
  ]);

  await expect(t.mutation(internal.importSupabase.run, data)).rejects.toThrow("already has jobs");
});
