/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { eraseSome } from "./lib/erase";
import schema from "./schema";
import { device, adminCalls, newClient, settings, setupCrm } from "./testHelpers.test-util";

const modules = import.meta.glob("./**/*.ts");
const ISSUER = "https://test.clerk.accounts.dev";
type Call = { method: string; path: string; query: Record<string, string>; body: any; key: string };

let calls: Call[];
let answers: Record<string, { status?: number; body: unknown }>;

const clerkUser = {
  id: "user_sam",
  first_name: "Sam",
  last_name: null,
  primary_email_address_id: "e2",
  email_addresses: [
    { id: "e1", email_address: "old@sam.example" },
    { id: "e2", email_address: "sam@sam.example" },
  ],
  phone_numbers: [{ phone_number: "+15550001111" }],
  private_metadata: { secret: "hush" },
  created_at: 1,
  last_active_at: 5,
  last_sign_in_at: 2,
  banned: false,
};
const clerkInvitation = {
  id: "inv_1",
  email_address: "new@shop.example",
  created_at: 3,
  url: "https://clerk.example/ticket",
  status: "pending",
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("CLERK_JWT_ISSUER_DOMAIN", ISSUER);
  vi.stubEnv("ADMIN_ACCOUNTS", "user_ray, user_second");
  vi.stubEnv("CLERK_SECRET_KEY", "sk_test_x");
  vi.stubEnv("RESEND_API_KEY", "");
  vi.stubEnv("APP_URL", "https://app.example/");
  calls = [];
  answers = {
    "GET /users": { body: [clerkUser] },
    "GET /users/count": { body: { total_count: 1 } },
    "GET /invitations": { body: { data: [clerkInvitation], total_count: 1 } },
    "POST /invitations": { body: clerkInvitation },
  };
  vi.stubGlobal("fetch", async (address: string, init: any) => {
    const url = new URL(address);
    const path = url.pathname.replace("/v1", "");
    calls.push({
      method: init.method,
      path,
      query: Object.fromEntries(url.searchParams),
      body: init.body && JSON.parse(init.body),
      key: init.headers.Authorization,
    });
    const { status = 200, body } = answers[`${init.method} ${path}`] ?? { body: {} };
    return new Response(JSON.stringify(body), { status });
  });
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
  return { t, ray: as("user_ray"), sam: as("user_sam") };
}
type User = ReturnType<typeof setup>["ray"];

describe("who gets in", () => {
  test("the list above covers every public function in admin.ts", async () => {
    const all = (await import("./admin")) as Record<string, any>;
    const open = Object.keys(all).filter((name) => all[name].isPublic);
    expect(Object.keys(adminCalls(setup().ray)).sort()).toEqual(open.sort());
  });

  test("other users, visitors, and everyone when no admin is set are refused", async () => {
    const { t, ray, sam } = setup();
    for (const [name, call] of Object.entries(adminCalls(sam))) {
      await expect(call(), name).rejects.toThrow("only for admins");
    }
    for (const [name, call] of Object.entries(adminCalls(t))) {
      await expect(call(), name).rejects.toThrow("sign in again");
    }
    vi.stubEnv("ADMIN_ACCOUNTS", "");
    for (const [name, call] of Object.entries(adminCalls(ray))) {
      await expect(call(), name).rejects.toThrow("only for admins");
    }
    expect(calls).toEqual([]);
  });

  test("only admins are told to show the page", async () => {
    const { ray, sam } = setup();
    expect((await ray.query(api.account.overview)).is_admin).toBe(true);
    expect((await sam.query(api.account.overview)).is_admin).toBe(false);
  });
});

describe("what an admin can see", () => {
  test("nothing that people save in Invoicer", async () => {
    const { t, ray, sam } = setup();
    await setupCrm(sam);
    await sam.mutation(api.account.saveSettings, settings);
    await t.run((ctx) =>
      ctx.db.insert("emails", {
        owner: `${ISSUER}|user_sam`,
        to: newClient.email,
        subject: "Invoice 1042",
        status: "failed",
        error: `${newClient.email} bounced`,
      }),
    );
    const saved = await t.run(async (ctx) => {
      const texts = new Set<string>();
      for (const table of Object.keys(schema.tables) as (keyof typeof schema.tables)[]) {
        for (const row of await ctx.db.query(table).collect()) {
          for (const value of Object.values(row)) {
            if (typeof value === "string" && value.length > 3) texts.add(value);
          }
        }
      }
      return [...texts].filter((text) => !["sent", "failed"].includes(text));
    });
    expect(saved.length).toBeGreaterThan(20);

    const { removeUser, ...others } = adminCalls(ray);
    for (const [name, call] of Object.entries(others)) {
      const shown = JSON.stringify(await call());
      expect(saved.filter((text) => shown.includes(text)), name).toEqual([]);
    }
    expect(await others.health()).toEqual({
      ready: true,
      email_ready: false,
      emails_sent: 0,
      emails_failed: 1,
    });
  });

  test("being an admin does not open anyone else's records", async () => {
    const { ray, sam } = setup();
    const { jobId, draftId, estimateId } = await setupCrm(sam);
    expect(await ray.query(api.jobs.dashboard, { jobId })).toBeNull();
    expect(await ray.query(api.invoices.get, { invoiceId: draftId })).toBeNull();
    expect(await ray.query(api.estimates.get, { estimateId })).toBeNull();
    expect((await ray.query(api.account.overview)).clients).toEqual([]);
  });

  test("accounts show a name, main email and dates, and nothing else from Clerk", async () => {
    const { ray } = setup();
    expect(await ray.action(api.admin.users, { search: " sam ", offset: 25 })).toEqual({
      total: 1,
      users: [
        {
          id: "user_sam",
          name: "Sam",
          email: "sam@sam.example",
          created_at: 1,
          last_active_at: 5,
          suspended: false,
          admin: false,
        },
      ],
    });
    expect(calls[0].query).toMatchObject({ query: "sam", offset: "25" });
    expect(calls[0].key).toBe("Bearer sk_test_x");
  });
});

describe("inviting", () => {
  test("makes a link that opens the sign-up page, emailed or not", async () => {
    const { ray } = setup();
    const made = await ray.action(api.admin.invite, { email: " new@shop.example ", send: false });
    expect(made.url).toBe("https://clerk.example/ticket");
    expect(calls[0].body).toEqual({
      email_address: "new@shop.example",
      notify: false,
      redirect_url: "https://app.example/auth/new",
    });
  });

  test("bad addresses never reach Clerk, and Clerk's own reason is shown", async () => {
    const { ray } = setup();
    const invite = (email: string) => ray.action(api.admin.invite, { email, send: true });
    await expect(invite("a@b.example, c@d.example")).rejects.toThrow("valid email");
    expect(calls).toEqual([]);
    answers["POST /invitations"] = {
      status: 422,
      body: { errors: [{ code: "duplicate_record", long_message: "Already invited." }] },
    };
    await expect(invite("new@shop.example")).rejects.toThrow("Already invited.");
  });
});

describe("accounts", () => {
  const rows = (t: ReturnType<typeof setup>["t"]) =>
    t.run(async (ctx) => {
      const counts: Record<string, number> = {};
      for (const table of Object.keys(schema.tables) as (keyof typeof schema.tables)[]) {
        counts[table] = (await ctx.db.query(table).collect()).length;
      }
      counts.files = (await ctx.db.system.query("_storage").collect()).length;
      return counts;
    });

  /** One of everything for a user. Fails when a new table isn't covered. */
  async function fill(t: ReturnType<typeof setup>["t"], user: User, id: string) {
    const { draftId } = await setupCrm(user);
    await user.mutation(api.account.saveSettings, settings);
    await user.mutation(api.invoices.markSent, { invoiceId: draftId, kind: "invoice" });
    await user.mutation(api.payments.add, {
      invoiceId: draftId,
      amount: 10,
      date: "2026-12-31",
      note: "",
    });
    await user.mutation(api.push.addDevice, { ...device, endpoint: `${device.endpoint}-${id}` });
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).buffer;
    await user.action(api.brand.saveLogo, { png });
    await t.run((ctx) =>
      ctx.db.insert("emails", {
        owner: `${ISSUER}|${id}`,
        to: "a@b.example",
        subject: "x",
        status: "sent",
        error: "",
      }),
    );
    await t.run((ctx) => ctx.db.insert("suspensions", { owner: `${ISSUER}|${id}` }));
  }

  test("deleting one erases every table, and leaves other accounts alone", async () => {
    const { t, ray, sam } = setup();
    await fill(t, ray, "user_ray");
    const before = await rows(t);
    expect(Object.entries(before).filter(([, count]) => !count)).toEqual([]);
    await fill(t, sam, "user_sam");

    await ray.action(api.admin.removeUser, { id: "user_sam" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(calls).toMatchObject([{ method: "DELETE", path: "/users/user_sam" }]);
    expect(await rows(t)).toEqual(before);
    expect((await ray.query(api.account.overview)).clients).toHaveLength(1);
  });

  test("records are found even if the address in the environment is written differently", async () => {
    const { t, ray, sam } = setup();
    await fill(t, sam, "user_sam");
    vi.stubEnv("CLERK_JWT_ISSUER_DOMAIN", `${ISSUER}/`);
    await ray.action(api.admin.removeUser, { id: "user_sam" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(Object.values(await rows(t)).every((count) => count === 0)).toBe(true);
  });

  test("a large account is erased over several rounds", async () => {
    const { t, sam } = setup();
    await fill(t, sam, "user_sam");
    let rounds = 1;
    while (!(await t.run((ctx) => eraseSome(ctx, `${ISSUER}|user_sam`, 2)))) rounds++;
    expect(rounds).toBeGreaterThan(3);
    expect(Object.values(await rows(t)).every((count) => count === 0)).toBe(true);
  });

  test("records stay when Clerk refuses, and trying again after it worked still erases", async () => {
    const { t, ray, sam } = setup();
    await setupCrm(sam);
    answers["DELETE /users/user_sam"] = { status: 500, body: null };
    await expect(ray.action(api.admin.removeUser, { id: "user_sam" })).rejects.toThrow();
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await rows(t)).jobs).toBe(1);

    answers["DELETE /users/user_sam"] = { status: 404, body: null };
    await ray.action(api.admin.removeUser, { id: "user_sam" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await rows(t)).jobs).toBe(0);
  });

  test("admins and made-up ids can't be suspended or deleted", async () => {
    const { ray } = setup();
    for (const id of ["user_ray", "user_second"]) {
      await expect(ray.action(api.admin.removeUser, { id })).rejects.toThrow("is an admin");
      await expect(ray.action(api.admin.setSuspended, { id, suspended: true })).rejects.toThrow(
        "is an admin",
      );
    }
    await expect(ray.action(api.admin.removeUser, { id: "user_sam/../x" })).rejects.toThrow("valid id");
    await expect(ray.action(api.admin.cancelInvitation, { id: "../users" })).rejects.toThrow("valid id");
    expect(calls).toEqual([]);
  });

  test("suspending and restoring", async () => {
    const { ray } = setup();
    await ray.action(api.admin.setSuspended, { id: "user_sam", suspended: true });
    await ray.action(api.admin.setSuspended, { id: "user_sam", suspended: false });
    expect(calls.map((c) => c.path)).toEqual(["/users/user_sam/ban", "/users/user_sam/unban"]);
  });

  test("a suspended account's clients get no automatic email until it is restored", async () => {
    const { t, ray, sam } = setup();
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_FROM", "invoices@mail.example");
    vi.stubEnv("EMAIL_ACCOUNTS", "*");
    const { draftId } = await setupCrm(sam);
    await sam.mutation(api.account.saveSettings, {
      ...settings,
      remind_on_due: true,
      notify_opened: true,
    });
    await sam.mutation(api.invoices.markSent, { invoiceId: draftId, kind: "invoice" });
    const link = await sam.action(api.share.link, { kind: "invoice", id: draftId });
    const sweep = async () => {
      await t.mutation(internal.reminders.sweep, { today: "2027-01-12" });
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      return calls.filter((c) => c.path === "/emails").length;
    };

    await ray.action(api.admin.setSuspended, { id: "user_sam", suspended: true });
    await t.mutation(api.share.opened, { token: link.split("/").pop()! });
    expect(await sweep()).toBe(0);
    await ray.action(api.admin.setSuspended, { id: "user_sam", suspended: false });
    expect(await sweep()).toBe(1);
  });
});
