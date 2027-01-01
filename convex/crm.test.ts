/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import {
  crmCalls,
  estimateForm,
  invoiceForm,
  newClient,
  settings,
  setupCrm,
} from "./testHelpers.test-util";

const modules = import.meta.glob("./**/*.ts");
const ISSUER = "https://test.clerk.accounts.dev";
const today = "2026-12-31";

beforeEach(() => {
  vi.stubEnv("CLERK_JWT_ISSUER_DOMAIN", ISSUER);
  vi.stubEnv("RESEND_API_KEY", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function setup() {
  const t = convexTest(schema, modules);
  const as = (id: string) =>
    t.withIdentity({ issuer: ISSUER, subject: id, tokenIdentifier: `${ISSUER}|${id}` });
  return { t, ray: as("user_ray"), other: as("user_other") };
}

/** Turns email on, with a stand-in for Resend that remembers what it was sent. */
function mockResend(ok = true) {
  vi.stubEnv("RESEND_API_KEY", "re_test");
  vi.stubEnv("EMAIL_FROM", "invoices@mail.example");
  vi.stubEnv("EMAIL_ACCOUNTS", "user_ray");
  vi.stubEnv("APP_URL", "https://app.example/");
  const sent: { url: string; headers: Record<string, string>; body: any }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: any) => {
    sent.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return new Response(JSON.stringify(ok ? { id: "1" } : { message: "Bad domain" }), {
      status: ok ? 200 : 422,
    });
  });
  return sent;
}
const mail = { to: "priya@harbor.example", subject: "Invoice 1042", message: "Hi", pdf: null };
const overview = (user: ReturnType<typeof setup>["ray"]) => user.query(api.account.overview);

describe("settings", () => {
  test("start off with the payment details last typed on an invoice, once", async () => {
    const { ray } = setup();
    await ray.mutation(api.account.prepare);
    const { draftId, billedItem } = await setupCrm(ray);
    await ray.mutation(api.account.prepare);
    expect((await overview(ray)).settings).toMatchObject({
      business_name: "Ray's Studio",
      payment_details: "Account 123",
      terms_days: 14,
    });
    await ray.mutation(api.invoices.updateDraft, {
      invoiceId: draftId,
      itemIds: [billedItem],
      ...invoiceForm,
      payable_details: "Something else",
    });
    await ray.mutation(api.account.prepare);
    expect((await overview(ray)).settings.payment_details).toBe("Account 123");
  });
});

describe("ownership", () => {
  test("nothing can be read or changed with another user's ids", async () => {
    const { ray, other } = setup();
    const crm = await setupCrm(ray);
    vi.stubEnv("RESEND_API_KEY", "re_test");
    for (const [name, call] of Object.entries(crmCalls(other, crm))) {
      if (name === "clients.history" || name === "estimates.get") {
        expect(await call(), name).toBeNull();
      } else await expect(call(), name).rejects.toThrow("not found");
    }
    expect(await overview(other)).toMatchObject({ jobs: [], invoices: [], clients: [], todos: [] });
  });

  test("another user's client can't be attached to your own job or note", async () => {
    const { ray, other } = setup();
    const { clientId } = await setupCrm(ray);
    const mine = await setupCrm(other);
    const job = {
      name: "x",
      due_date: "",
      billing_type: "hourly" as const,
      hourly_rate: 1,
      currency: "USD",
    };
    const old = { client_name: "", client_email: "", client_address: "" };
    for (const attempt of [
      other.mutation(api.jobs.create, { ...job, ...old, clientId }),
      other.mutation(api.jobs.update, {
        ...job,
        jobId: mine.jobId,
        clientId,
        estimate_amount: null,
        estimate_hours: null,
      }),
      other.mutation(api.notes.add, { clientId, text: "x" }),
    ]) {
      await expect(attempt).rejects.toThrow("Client not found");
    }
  });
});

describe("clients from older jobs", () => {
  const imported = (name: string | null, client: string | null, email: string | null = null) => ({
    id: name ?? "x",
    name: name ?? "x",
    client_name: client,
    client_email: email,
    client_address: null,
    billing_type: null,
    hourly_rate: 20,
    currency: null,
  });

  test("imported jobs get one client per name, and running it again changes nothing", async () => {
    const { t, ray } = setup();
    await t.mutation(internal.importSupabase.run, {
      clerkUserId: "user_ray",
      jobs: [
        imported("Oldest", "Acme  Ltd", "old@acme.example"),
        imported("Middle", " acme ltd ", "new@acme.example"),
        imported("Newest", "Bakery"),
        imported("Nobody", null),
      ],
      invoices: [],
      work_items: [],
      payments: [],
    });
    await ray.mutation(api.account.prepare);
    const first = await overview(ray);
    expect(first.clients.map((c) => [c.name, c.email])).toEqual([
      ["acme ltd", "new@acme.example"],
      ["Bakery", ""],
    ]);
    const byName = Object.fromEntries(first.jobs.map((j) => [j.name, j]));
    expect(byName.Oldest.client_id).toBe(byName.Middle.client_id);
    expect(byName.Nobody).toMatchObject({ client_id: null, status: "active" });

    await ray.mutation(api.account.prepare);
    expect(await overview(ray)).toEqual(first);
  });

  test("a job from before this update still opens, with everything filled in", async () => {
    const { t, ray } = setup();
    const jobId = await t.run((ctx) =>
      ctx.db.insert("jobs", {
        owner: `${ISSUER}|user_ray`,
        name: "Old",
        client_name: "Acme",
        client_email: "",
        client_address: "",
        billing_type: "flat",
        hourly_rate: 500,
        currency: "USD",
      }),
    );
    const page = (await ray.query(api.jobs.dashboard, { jobId }))!;
    expect(page).toMatchObject({ client: null, estimates: [], todos: [], activity: [] });
    expect(page.money).toMatchObject({ price: 500, left: 500 });
    expect((await overview(ray)).jobs[0]).toMatchObject({ status: "active", due_date: "" });
  });

  test("typing a known client's name on a new job uses that client", async () => {
    const { ray } = setup();
    await setupCrm(ray);
    await ray.mutation(api.jobs.create, {
      name: "Second",
      client_name: "harbor dental",
      client_email: "",
      client_address: "",
      billing_type: "hourly",
      hourly_rate: 1,
      currency: "USD",
    });
    const { clients, jobs } = await overview(ray);
    expect(clients).toHaveLength(1);
    expect(new Set(jobs.map((j) => j.client_id))).toEqual(new Set([clients[0]._id]));
  });

  test("editing a client updates their jobs, and a client with jobs can't be deleted", async () => {
    const { ray } = setup();
    const { clientId, jobId } = await setupCrm(ray);
    await ray.mutation(api.clients.update, { ...newClient, clientId, name: "Harbor", email: "" });
    const { job } = (await ray.query(api.jobs.dashboard, { jobId }))!;
    expect(job).toMatchObject({ client_name: "Harbor", client_email: "" });
    await expect(ray.mutation(api.clients.remove, { clientId })).rejects.toThrow("has jobs");
    const spare = await ray.mutation(api.clients.create, { ...newClient, name: "Spare" });
    await ray.mutation(api.clients.remove, { clientId: spare });
    expect((await overview(ray)).clients).toHaveLength(1);
  });
});

describe("where a job's money stands", () => {
  test("work moves from ready to awaiting to paid, and void invoices count for nothing", async () => {
    const { ray } = setup();
    const { jobId, clientId, openItem, draftId } = await setupCrm(ray);
    await ray.mutation(api.jobs.update, {
      jobId,
      clientId,
      name: "Website redesign",
      due_date: "",
      billing_type: "hourly",
      hourly_rate: 95,
      currency: "USD",
      estimate_amount: 1000,
      estimate_hours: 10,
    });
    const money = async () => (await ray.query(api.jobs.dashboard, { jobId }))!.money;
    // One item on a draft, one not billed at all: both are still ready to bill.
    expect(await money()).toMatchObject({
      paid: 0,
      awaiting: 0,
      ready: 380,
      unbilled: 190,
      left: 620,
    });

    await ray.mutation(api.invoices.markSent, { invoiceId: draftId, kind: "invoice" });
    await ray.mutation(api.payments.add, { invoiceId: draftId, amount: 90, date: today, note: "" });
    expect(await money()).toMatchObject({
      paid: 90,
      awaiting: 100,
      ready: 190,
      billed: 190,
      left: 620,
    });

    const second = await ray.mutation(api.invoices.create, {
      ...invoiceForm,
      invoice_number: "1043",
      jobId,
      itemIds: [openItem],
    });
    await ray.mutation(api.invoices.voidInvoice, { invoiceId: second });
    expect(await money()).toMatchObject({ paid: 90, awaiting: 100, ready: 190, billed: 190 });
    expect((await overview(ray)).jobs[0].money).toEqual(await money());
  });

  test("the currency can't change once there is an invoice", async () => {
    const { ray } = setup();
    const { jobId } = await setupCrm(ray);
    await expect(
      ray.mutation(api.jobs.update, {
        jobId,
        clientId: null,
        name: "x",
        due_date: "",
        billing_type: "hourly",
        hourly_rate: 1,
        currency: "EUR",
        estimate_amount: null,
        estimate_hours: null,
      }),
    ).rejects.toThrow("currency can't change");
  });
});

describe("drafts and invoice numbers", () => {
  test("a draft holds its work, can be edited, and gives the work back when deleted", async () => {
    const { ray } = setup();
    const { jobId, billedItem, openItem, draftId } = await setupCrm(ray);
    const create = (invoice_number: string) =>
      ray.mutation(api.invoices.create, {
        ...invoiceForm,
        invoice_number,
        jobId,
        itemIds: [billedItem],
      });
    await expect(create("1043")).rejects.toThrow("already on an invoice");
    await expect(
      ray.mutation(api.payments.add, { invoiceId: draftId, amount: 1, date: today, note: "" }),
    ).rejects.toThrow("Send this invoice");
    await expect(ray.mutation(api.invoices.voidInvoice, { invoiceId: draftId })).rejects.toThrow(
      "draft",
    );

    await ray.mutation(api.invoices.updateDraft, {
      ...invoiceForm,
      invoiceId: draftId,
      itemIds: [openItem],
      notes: "Thanks",
    });
    // Editing held work keeps it a draft.
    await ray.mutation(api.workItems.update, {
      itemId: openItem,
      description: "Build",
      date: today,
      hours: 3,
      amount: 0,
    });
    const { invoice, workItems } = (await ray.query(api.invoices.get, { invoiceId: draftId }))!;
    expect(invoice).toMatchObject({ status: "draft", total_amount: 285, notes: "Thanks" });
    expect(workItems.map((i) => i._id)).toEqual([openItem]);

    await ray.mutation(api.invoices.removeDraft, { invoiceId: draftId });
    expect(await ray.query(api.invoices.get, { invoiceId: draftId })).toBeNull();
    await create("1042");
  });

  test("a sent invoice can't be edited or deleted like a draft", async () => {
    const { ray } = setup();
    const { draftId: invoiceId, openItem } = await setupCrm(ray);
    await ray.mutation(api.invoices.markSent, { invoiceId, kind: "invoice" });
    await expect(ray.mutation(api.invoices.removeDraft, { invoiceId })).rejects.toThrow(
      "been sent",
    );
    await expect(
      ray.mutation(api.invoices.updateDraft, { ...invoiceForm, invoiceId, itemIds: [openItem] }),
    ).rejects.toThrow("been sent");
  });

  test("numbers follow on, start where Settings says, and are never used twice", async () => {
    const { ray, other } = setup();
    expect((await overview(ray)).settings.next_invoice_number).toBe("1001");
    const { jobId, openItem } = await setupCrm(ray);
    const next = async () => (await overview(ray)).settings.next_invoice_number;
    expect(await next()).toBe("1043");
    await expect(
      ray.mutation(api.invoices.create, { ...invoiceForm, jobId, itemIds: [openItem] }),
    ).rejects.toThrow("1042 is already used");

    await ray.mutation(api.account.saveSettings, { ...settings, next_invoice_number: "INV-0099" });
    await ray.mutation(api.invoices.create, {
      ...invoiceForm,
      invoice_number: await next(),
      jobId,
      itemIds: [openItem],
    });
    expect(await next()).toBe("INV-0100");
    await setupCrm(other); // the same number is fine in someone else's account
  });
});

describe("estimates", () => {
  test("sending quotes the job, accepting makes it active and can bill half", async () => {
    const { ray } = setup();
    const { jobId, estimateId } = await setupCrm(ray);
    await ray.mutation(api.account.saveSettings, settings);
    await ray.mutation(api.estimates.markSent, { estimateId });
    expect((await overview(ray)).jobs[0]).toMatchObject({
      status: "quoted",
      estimate: { status: "sent", total_amount: 1850.5 },
    });

    const invoiceId = await ray.mutation(api.estimates.accept, {
      estimateId,
      deposit: true,
      today,
    });
    const { job, money } = (await ray.query(api.jobs.dashboard, { jobId }))!;
    expect(job).toMatchObject({ status: "active", billing_type: "flat", hourly_rate: 1850.5 });
    expect(money.price).toBe(1850.5);
    const page = (await ray.query(api.invoices.get, { invoiceId: invoiceId! }))!;
    expect(page.invoice).toMatchObject({
      status: "draft",
      invoice_number: "1043",
      total_amount: 925.25,
      due_date: "2027-01-14",
      payable_details: "Account 123",
    });
    await expect(
      ray.mutation(api.estimates.accept, { estimateId, deposit: false, today }),
    ).rejects.toThrow("already accepted");
    await expect(
      ray.mutation(api.estimates.update, { estimateId, ...estimateForm }),
    ).rejects.toThrow("can't be changed");
  });

  test("lines need text and a real amount", async () => {
    const { ray } = setup();
    const { jobId } = await setupCrm(ray);
    const create = (items: { description: string; amount: number }[]) =>
      ray.mutation(api.estimates.create, { ...estimateForm, estimate_number: "9", jobId, items });
    await expect(create([])).rejects.toThrow("at least one line");
    await expect(create([{ description: "x", amount: NaN }])).rejects.toThrow("valid amount");
    await expect(create([{ description: " ", amount: 1 }])).rejects.toThrow("description");
  });
});

describe("history", () => {
  test("only notes can be deleted, and notes count as contact", async () => {
    const { ray } = setup();
    const { jobId, clientId, noteId, draftId } = await setupCrm(ray);
    expect((await overview(ray)).clients[0].last_contact).not.toBeNull();
    await ray.mutation(api.invoices.markSent, { invoiceId: draftId, kind: "invoice" });
    await ray.mutation(api.notes.remove, { activityId: noteId });
    const [entry, ...rest] = (await ray.query(api.jobs.dashboard, { jobId }))!.activity;
    expect(rest).toEqual([]);
    expect(entry.title).toBe("Invoice 1042 sent");
    await expect(ray.mutation(api.notes.remove, { activityId: entry._id })).rejects.toThrow(
      "Only notes",
    );
    expect(await ray.query(api.clients.history, { clientId })).toHaveLength(1);
  });

  test("finished to-dos leave the overview but stay on the job", async () => {
    const { ray } = setup();
    const { jobId, todoId } = await setupCrm(ray);
    await ray.mutation(api.todos.setDone, { todoId, done: true });
    expect((await overview(ray)).todos).toEqual([]);
    expect((await ray.query(api.jobs.dashboard, { jobId }))!.todos).toMatchObject([{ done: true }]);
  });
});

describe("links clients open", () => {
  async function shared() {
    const { t, ray, other } = setup();
    const crm = await setupCrm(ray);
    await ray.mutation(api.account.saveSettings, settings);
    const link = await ray.action(api.share.link, { kind: "invoice", id: crm.draftId });
    return { t, ray, other, crm, link, token: link.split("/").pop()! };
  }

  test("the link for a flat-price job never carries hours or rates", async () => {
    const { t, ray, crm, token } = await shared();
    const { jobId } = crm;
    await ray.mutation(api.jobs.updateSettings, { jobId, billing_type: "flat", hourly_rate: 95 });
    const hidden = { total_hours: null, items: [{ description: "Design", date: "2026-12-21", hours: 0, amount: 190 }] };
    const sent = await t.query(api.share.get, { token });
    expect(sent).toMatchObject(hidden);
    expect(sent!.items[0]).not.toHaveProperty("rate");

    // A void invoice shows its own copy of the work.
    await ray.mutation(api.invoices.markSent, { invoiceId: crm.draftId, kind: "invoice" });
    await ray.mutation(api.invoices.voidInvoice, { invoiceId: crm.draftId });
    const voided = await t.query(api.share.get, { token });
    expect(voided).toMatchObject({ status: "void", ...hidden });
    expect(voided!.items[0]).not.toHaveProperty("rate");

    const estimate = await ray.action(api.share.link, { kind: "estimate", id: crm.estimateId });
    const page = (await t.query(api.share.get, { token: estimate.split("/").pop()! }))!;
    expect(page.total_hours).toBeNull();
    expect(page.items.every((item) => item.hours === 0 && !("rate" in item))).toBe(true);
  });

  test("show the invoice and nothing else about the account", async () => {
    const { t, ray, crm, link, token } = await shared();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(await ray.action(api.share.link, { kind: "invoice", id: crm.draftId })).toBe(link);
    const page = (await t.query(api.share.get, { token }))!;
    expect(page).toMatchObject({
      number: "1042",
      total_amount: 190,
      to: { name: "Harbor Dental" },
    });
    const text = JSON.stringify(page);
    for (const secret of ["Six treatments", "user_ray", "Build", "priya@", ...Object.values(crm)]) {
      expect(text).not.toContain(secret);
    }
  });

  test("wrong or empty tokens find nothing", async () => {
    const { t, token } = await shared();
    for (const bad of ["", "undefined", token.slice(0, 40), "0".repeat(64)]) {
      expect(await t.query(api.share.get, { token: bad })).toBeNull();
      await t.mutation(api.share.opened, { token: bad });
    }
  });

  test("count visits, but not refreshes or the owner", async () => {
    vi.useFakeTimers();
    const { t, ray, crm, token } = await shared();
    const seen = async () =>
      (await ray.query(api.invoices.get, { invoiceId: crm.draftId }))!.activity.filter(
        (a) => a.kind === "opened",
      );
    await ray.mutation(api.share.opened, { token });
    expect(await seen()).toEqual([]);
    await t.mutation(api.share.opened, { token });
    await t.mutation(api.share.opened, { token });
    expect(await seen()).toMatchObject([{ count: 1 }]);
    vi.setSystemTime(Date.now() + 60 * 60 * 1000);
    await t.mutation(api.share.opened, { token });
    expect(await seen()).toMatchObject([{ count: 2 }]);
  });

  test("a void invoice still shows its lines, marked void", async () => {
    const { t, ray, crm, token } = await shared();
    await ray.mutation(api.invoices.markSent, { invoiceId: crm.draftId, kind: "invoice" });
    await ray.mutation(api.invoices.voidInvoice, { invoiceId: crm.draftId });
    expect(await t.query(api.share.get, { token })).toMatchObject({
      status: "void",
      items: [{ description: "Design" }],
    });
  });
});

describe("email", () => {
  test("is off without a key, and for accounts that aren't listed", async () => {
    const { ray, other } = setup();
    const { draftId } = await setupCrm(ray);
    const send = () => ray.action(api.email.send, { kind: "invoice", id: draftId, ...mail });
    expect((await overview(ray)).can_email).toBe(false);
    await expect(send()).rejects.toThrow("isn't set up");

    const sent = mockResend();
    expect((await overview(ray)).can_email).toBe(true);
    expect((await overview(other)).can_email).toBe(false);
    const theirs = await setupCrm(other);
    await expect(
      other.action(api.email.send, { kind: "invoice", id: theirs.draftId, ...mail }),
    ).rejects.toThrow("isn't set up");
    expect(sent).toEqual([]);
  });

  test("sends the invoice, issues the draft and writes it in the history", async () => {
    const { ray } = setup();
    const { draftId } = await setupCrm(ray);
    await ray.mutation(api.account.saveSettings, settings);
    const sent = mockResend();
    await ray.action(api.email.send, {
      kind: "invoice",
      id: draftId,
      ...mail,
      message: "Hi <script>alert(1)</script>\nThanks",
      pdf: { filename: "../in voice.pdf", content: "JVBERi0xLjM=" },
    });
    const { headers, body } = sent[0];
    expect(body).toMatchObject({
      from: `"Ray's Studio" <invoices@mail.example>`,
      to: mail.to,
      reply_to: "ray@studio.example",
      attachments: [{ filename: "..-in-voice.pdf", content: "JVBERi0xLjM=" }],
    });
    expect(headers["Idempotency-Key"]).toBeTruthy();
    expect(body.html).toContain("Hi &lt;script&gt;");
    expect(body.html).not.toContain("<script>");
    expect(body.html).toMatch(/href="https:\/\/app\.example\/view\/[0-9a-f]{64}"/);
    const { invoice, activity } = (await ray.query(api.invoices.get, { invoiceId: draftId }))!;
    expect(invoice.status).toBe("unpaid");
    expect(activity).toMatchObject([{ kind: "email", detail: `To ${mail.to}` }]);
  });

  test("a refused email leaves the draft a draft", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { ray } = setup();
    const { draftId } = await setupCrm(ray);
    mockResend(false);
    await expect(
      ray.action(api.email.send, { kind: "invoice", id: draftId, ...mail }),
    ).rejects.toThrow("couldn't be sent");
    const { invoice, activity } = (await ray.query(api.invoices.get, { invoiceId: draftId }))!;
    expect(invoice.status).toBe("draft");
    expect(activity).toEqual([]);
  });

  test("goes to one plain address, with a real PDF, and stops at the daily limit", async () => {
    const { t, ray } = setup();
    const { draftId } = await setupCrm(ray);
    const sent = mockResend();
    const send = (extra: object) =>
      ray.action(api.email.send, { kind: "invoice", id: draftId, ...mail, ...extra });
    for (const to of [
      "a@b.example, c@d.example",
      "A <a@b.example>",
      "a@b.example\nBcc: x@y.example",
      "x",
    ]) {
      await expect(send({ to })).rejects.toThrow("valid email");
    }
    await expect(send({ pdf: { filename: "a.pdf", content: "PGh0bWw+" } })).rejects.toThrow(
      "attachment",
    );
    await t.run(async (ctx) => {
      const row = {
        owner: `${ISSUER}|user_ray`,
        to: "",
        subject: "",
        status: "sent",
        error: "",
      } as const;
      for (let i = 0; i < 50; i++) await ctx.db.insert("emails", row);
    });
    await expect(send({})).rejects.toThrow("limit");
    expect(sent).toEqual([]);
  });
});

describe("private invoice links", () => {
  async function linked() {
    const { t, ray } = setup();
    const { draftId } = await setupCrm(ray);
    const makeLink = async () =>
      (await ray.action(api.share.link, { kind: "invoice", id: draftId })).split("/").pop()!;
    const token = await makeLink();
    await ray.mutation(api.invoices.markSent, { invoiceId: draftId, kind: "invoice" });
    const seen = () => t.query(api.share.get, { token });
    return { t, ray, draftId, token, makeLink, seen };
  }

  test("give bank details only while something is owed", async () => {
    const { ray, draftId, seen } = await linked();
    const pay = (amount: number) =>
      ray.mutation(api.payments.add, { invoiceId: draftId, amount, date: today, note: "" });
    await pay(100);
    expect((await seen())!.from.payment_details).toBe("Account 123");
    await pay(90);
    expect((await seen())!.from.payment_details).toBe("");
  });

  test("give no bank details once the invoice is void", async () => {
    const { ray, draftId, seen } = await linked();
    await ray.mutation(api.invoices.voidInvoice, { invoiceId: draftId });
    expect((await seen())!.from.payment_details).toBe("");
  });

  test("include the exact rate, so the client's PDF matches", async () => {
    const { seen } = await linked();
    expect((await seen())!.items[0]).toMatchObject({ rate: 95 });
  });

  test("stop working when turned off, and sharing again makes a new one", async () => {
    const { t, ray, draftId, token, makeLink, seen } = await linked();
    await ray.mutation(api.share.turnOff, { document: { kind: "invoice", id: draftId } });
    expect(await seen()).toBeNull();
    const next = await makeLink();
    expect(next).not.toBe(token);
    expect(await t.query(api.share.get, { token: next })).not.toBeNull();
    expect(await seen()).toBeNull();
  });
});

describe("automatic reminders", () => {
  async function due(on: Partial<typeof settings>) {
    vi.useFakeTimers();
    const { t, ray } = setup();
    const { draftId } = await setupCrm(ray);
    await ray.mutation(api.account.saveSettings, { ...settings, ...on });
    await ray.mutation(api.invoices.markSent, { invoiceId: draftId, kind: "invoice" });
    const sent = mockResend();
    const sweep = async (day: string) => {
      await t.mutation(internal.reminders.sweep, { today: day });
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      return sent.splice(0).map((s) => s.body.subject);
    };
    return { t, ray, draftId, sweep };
  }

  test("stay off until they are turned on", async () => {
    const { sweep } = await due({});
    expect([await sweep("2027-01-12"), await sweep("2027-01-19")]).toEqual([[], []]);
  });

  test("go out on the due date and each week after, once a day", async () => {
    const { sweep } = await due({ remind_on_due: true, remind_weekly: true });
    expect(await sweep("2027-01-11")).toEqual([]);
    expect(await sweep("2027-01-12")).toEqual(["Invoice 1042 is due today"]);
    expect(await sweep("2027-01-12")).toEqual([]);
    expect(await sweep("2027-01-15")).toEqual([]);
    expect(await sweep("2027-01-19")).toEqual(["Invoice 1042 is overdue"]);
  });

  test("another account with a pile of invoices can't hold them up", async () => {
    const { t, sweep } = await due({ remind_on_due: true });
    const other = t.withIdentity({ tokenIdentifier: `${ISSUER}|user_other` });
    const { draftId } = await setupCrm(other);
    await other.mutation(api.account.saveSettings, { ...settings, remind_on_due: true });
    await t.run(async (ctx) => {
      const { _id, _creationTime, ...invoice } = (await ctx.db.get(draftId))!;
      for (let i = 0; i < 600; i++) {
        await ctx.db.insert("invoices", { ...invoice, status: "unpaid" });
      }
    });
    expect(await sweep("2027-01-12")).toEqual(["Invoice 1042 is due today"]);
  });

  test("stop once the invoice is paid", async () => {
    const { ray, draftId, sweep } = await due({ remind_on_due: true });
    await ray.mutation(api.payments.add, {
      invoiceId: draftId,
      amount: 190,
      date: today,
      note: "",
    });
    expect(await sweep("2027-01-12")).toEqual([]);
  });

  test("the user can be told when a client opens an invoice", async () => {
    const { t, ray, draftId } = await due({ notify_opened: true });
    const sent = mockResend();
    const link = await ray.action(api.share.link, { kind: "invoice", id: draftId });
    await t.mutation(api.share.opened, { token: link.split("/").pop()! });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(sent.map((s) => [s.body.to, s.body.subject])).toEqual([
      [settings.email, "Invoice 1042 was opened"],
    ]);
  });
});
