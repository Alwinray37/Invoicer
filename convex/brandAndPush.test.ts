/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { sendNotification } from "web-push";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { emailHtml } from "./lib/emailTemplate";
import { contrast, DEFAULT_LOOK, FONTS, palette } from "./lib/look";
import { isPushService } from "./push";
import schema from "./schema";
import { device, invoiceForm, settings, setupCrm } from "./testHelpers.test-util";

vi.mock("web-push", () => ({ sendNotification: vi.fn() }));

const modules = import.meta.glob("./**/*.ts");
const ISSUER = "https://test.clerk.accounts.dev";
const today = "2026-12-31";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("CLERK_JWT_ISSUER_DOMAIN", ISSUER);
  vi.stubEnv("VAPID_PUBLIC_KEY", "public");
  vi.stubEnv("VAPID_PRIVATE_KEY", "private");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function setup() {
  const t = convexTest(schema, modules);
  const as = (id: string) =>
    t.withIdentity({ issuer: ISSUER, subject: id, tokenIdentifier: `${ISSUER}|${id}` });
  return { t, ray: as("user_ray"), other: as("user_other") };
}
type User = ReturnType<typeof setup>["ray"];

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const png = (size = 20) => new Uint8Array([...PNG, ...Array(size).fill(1)]).buffer;

describe("look", () => {
  const look = { ...DEFAULT_LOOK, accent: "#1A73E8", heading: "bitter", template: "classic" as const };
  const lookOf = async (user: User) => (await user.query(api.account.overview)).look;

  test("starts as Invoicer's own, and saving Settings leaves it alone", async () => {
    const { ray, other } = setup();
    expect(await lookOf(ray)).toEqual({ ...DEFAULT_LOOK, logo_url: "" });
    await ray.mutation(api.brand.save, { look });
    await ray.mutation(api.account.saveSettings, settings);
    expect(await lookOf(ray)).toMatchObject({ ...look, accent: "#1a73e8" });
    expect(await lookOf(other)).toMatchObject(DEFAULT_LOOK);
  });

  test("refuses colors and fonts that could carry something else", async () => {
    const { ray } = setup();
    for (const bad of [
      { accent: "red;background:url(//x)" },
      { paper: "#fff" },
      { heading: "constructor" },
      { text: "syne" }, // only for headings
      { invoice_title: "x".repeat(31) },
    ]) {
      await expect(ray.mutation(api.brand.save, { look: { ...look, ...bad } })).rejects.toThrow();
    }
  });

  test("a logo must be a small PNG, and replacing it deletes the old file", async () => {
    const { t, ray } = setup();
    await expect(
      ray.action(api.brand.saveLogo, { png: new TextEncoder().encode("<svg onload=x>").buffer }),
    ).rejects.toThrow("can't be used");
    await expect(ray.action(api.brand.saveLogo, { png: png(400_001) })).rejects.toThrow();

    await ray.action(api.brand.saveLogo, { png: png() });
    await ray.action(api.brand.saveLogo, { png: png(30) });
    expect((await lookOf(ray)).logo_url).not.toBe("");
    const files = () => t.run((ctx) => ctx.db.system.query("_storage").collect());
    expect(await files()).toHaveLength(1);
    await ray.mutation(api.brand.removeLogo);
    expect(await files()).toHaveLength(0);
    expect((await lookOf(ray)).logo_url).toBe("");
  });

  test("a private link leaves out the hours, rates and dates the invoice hides", async () => {
    const { t, ray } = setup();
    const { draftId } = await setupCrm(ray);
    const link = await ray.action(api.share.link, { kind: "invoice", id: draftId });
    const shared = async () => (await t.query(api.share.get, { token: link.split("/").pop()! }))!;
    const full = await shared();
    expect(full.total_hours).toBeGreaterThan(0);
    expect(full.items.every((i) => i.hours && i.date)).toBe(true);

    await ray.mutation(api.brand.save, { look: { ...look, show_hours: false, show_dates: false } });
    const hidden = await shared();
    expect(hidden.total_hours).toBeNull();
    for (const item of hidden.items) expect(item).toMatchObject({ hours: 0, date: "" });
    expect(hidden.items.some((i) => "rate" in i)).toBe(false);
    expect(hidden.total_amount).toBe(full.total_amount);

    await ray.mutation(api.brand.save, { look });
    await t.run(async (ctx) => {
      const invoice = (await ctx.db.get(draftId))!;
      await ctx.db.patch(invoice.job_id, { billing_type: "flat" });
    });
    const flat = await shared();
    expect(flat.total_hours).toBeNull();
    expect(flat.items.every((i) => i.hours === 0 && !("rate" in i) && i.date)).toBe(true);
  });

  test("clients see it on their link", async () => {
    const { t, ray } = setup();
    const { draftId } = await setupCrm(ray);
    await ray.mutation(api.brand.save, { look });
    const link = await ray.action(api.share.link, { kind: "invoice", id: draftId });
    const shared = await t.query(api.share.get, { token: link.split("/").pop()! });
    expect(shared?.look).toMatchObject({ template: "classic", accent: "#1a73e8" });
  });

  test("text is readable whatever colors are picked", () => {
    const colors = ["#000000", "#ffffff", "#c8f04a", "#1a73e8", "#ff0000", "#777777", "#ffe600"];
    for (const accent of colors) {
      for (const button of colors) {
        for (const paper of colors) {
          const p = palette({ accent, button, paper });
          const name = `${accent} ${button} ${paper}`;
          expect(contrast(p.ink, p.paper), name).toBeGreaterThan(7);
          expect(contrast(p.muted, p.paper), name).toBeGreaterThan(4.5);
          expect(contrast(p.onAccent, p.accent), name).toBeGreaterThanOrEqual(4.5);
          expect(contrast(p.onButton, p.button), name).toBeGreaterThanOrEqual(4.5);
          expect(contrast(p.onAccentButton, p.onAccent), name).toBeGreaterThan(7);
          expect(contrast(p.accentInk, "#ffffff"), name).toBeGreaterThan(4.5);
        }
      }
    }
  });

  test("emails use it, and a logo can't break out of its tag", () => {
    const html = emailHtml({
      heading: "Invoice 1",
      amount: "",
      line: "",
      message: "Hi",
      button: null,
      business: '"><script>',
      look: { ...look, logo_url: "https://x.example/logo" },
    });
    expect(html).toContain("background:#1A73E8");
    expect(html).toContain('src="https://x.example/logo"');
    expect(html).not.toContain("<script>");
  });

  test("every font has its files", () => {
    const files = Object.keys(import.meta.glob("../public/fonts/*"));
    for (const [id, font] of Object.entries(FONTS)) {
      const has = (name: string) => files.includes(`../public/fonts/${name}`);
      expect(has(`${id}.woff2`) || has(`${id}-400.woff2`), id).toBe(true);
      expect(has(`${id}-700.ttf`), id).toBe(true);
      expect("headingOnly" in font || has(`${id}-400.ttf`), id).toBe(true);
    }
  });
});

describe("notifications", () => {
  function mockPush(statusCode?: number) {
    const sent: { to: string; message: Record<string, string> }[] = [];
    vi.mocked(sendNotification).mockImplementation(async (to, message) => {
      sent.push({ to: to.endpoint, message: JSON.parse(String(message)) });
      if (statusCode) throw Object.assign(new Error("gone"), { statusCode });
      return { statusCode: 201, body: "", headers: {} };
    });
    return sent;
  }
  const flush = (t: ReturnType<typeof setup>["t"]) =>
    t.finishAllScheduledFunctions(vi.runAllTimers);
  const devices = async (user: User) => (await user.query(api.push.status)).devices;

  test("only go to real push services", () => {
    for (const ok of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://web.push.apple.com/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://wns2-par02p.notify.windows.com/w/?token=abc",
    ]) {
      expect(isPushService(ok), ok).toBe(true);
    }
    for (const bad of [
      "http://fcm.googleapis.com/x",
      "https://fcm.googleapis.com.evil.example/x",
      "https://evilfcm.googleapis.com/x",
      "https://fcm.googleapis.com:8443/x",
      "https://user@fcm.googleapis.com/x",
      "https://push.apple.com.evil.example/",
      "https://169.254.169.254/latest",
      "nonsense",
    ]) {
      expect(isPushService(bad), bad).toBe(false);
    }
  });

  test("say when a client opens an invoice, the first time only", async () => {
    const sent = mockPush();
    const { t, ray } = setup();
    const { draftId } = await setupCrm(ray);
    await ray.mutation(api.push.addDevice, device);
    const link = await ray.action(api.share.link, { kind: "invoice", id: draftId });
    const token = link.split("/").pop()!;
    await t.mutation(api.share.opened, { token });
    await t.mutation(api.share.opened, { token });
    await flush(t);
    expect(sent).toEqual([
      {
        to: device.endpoint,
        message: {
          title: "Harbor Dental opened invoice 1042",
          body: "Website redesign",
          path: `/invoices/${draftId}`,
          tag: draftId,
        },
      },
    ]);
  });

  test("sum up the morning, and stay quiet on a day with nothing", async () => {
    const sent = mockPush();
    const { t, ray, other } = setup();
    const { draftId, jobId } = await setupCrm(ray);
    await ray.mutation(api.push.addDevice, device);
    await other.mutation(api.push.addDevice, { ...device, endpoint: `${device.endpoint}2` });
    await ray.mutation(api.todos.add, { jobId, text: "Call", due_date: "2026-12-30" });
    await ray.mutation(api.invoices.markSent, { invoiceId: draftId, kind: "invoice" });
    expect(await t.mutation(internal.push.morning, { today: invoiceForm.due_date })).toBe(2);
    await flush(t);
    expect(sent.map((s) => s.message.body)).toEqual(["1 to-do, 1 invoice due today"]);

    await ray.mutation(api.push.choose, { opened: true, morning: false });
    await t.mutation(internal.push.morning, { today });
    await flush(t);
    expect(sent).toHaveLength(1);
  });

  test("stop while an account is suspended, and start again when it is restored", async () => {
    const sent = mockPush();
    const { t, ray } = setup();
    const { draftId, jobId } = await setupCrm(ray);
    await ray.mutation(api.push.addDevice, device);
    await ray.mutation(api.todos.add, { jobId, text: "Call", due_date: today });
    const owner = `${ISSUER}|user_ray`;
    const link = await ray.action(api.share.link, { kind: "invoice", id: draftId });

    await t.mutation(internal.admin.saveSuspended, { owner, suspended: true });
    await t.mutation(internal.push.morning, { today });
    await t.mutation(api.share.opened, { token: link.split("/").pop()! });
    await flush(t);
    expect(sent).toEqual([]);

    await t.mutation(internal.admin.saveSuspended, { owner, suspended: false });
    await t.mutation(internal.push.morning, { today });
    await flush(t);
    expect(sent.map((s) => s.message.title)).toEqual(["Today"]);
  });

  test("a device belongs to whoever signed in on it last", async () => {
    const { ray, other } = setup();
    await ray.mutation(api.push.addDevice, device);
    await other.mutation(api.push.removeDevice, { endpoint: device.endpoint });
    expect(await devices(ray)).toHaveLength(1);
    await other.mutation(api.push.addDevice, device);
    expect(await devices(ray)).toHaveLength(0);
    expect(await devices(other)).toHaveLength(1);
    for (let i = 0; i < 12; i++) {
      await ray.mutation(api.push.addDevice, { ...device, endpoint: `${device.endpoint}/${i}` });
    }
    expect(await devices(ray)).toHaveLength(10);
  });

  test("a device that has gone is forgotten", async () => {
    mockPush(410);
    const { t, ray } = setup();
    await ray.mutation(api.push.addDevice, device);
    await ray.mutation(api.push.test);
    await flush(t);
    expect(await devices(ray)).toHaveLength(0);
  });

  test("stay off until the server has its keys", async () => {
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    const sent = mockPush();
    const { t, ray } = setup();
    await ray.mutation(api.push.addDevice, device);
    expect((await ray.query(api.push.status)).public_key).toBe("");
    await expect(ray.mutation(api.push.test)).rejects.toThrow("set up");
    expect(await t.mutation(internal.push.morning, { today })).toBe(0);
    expect(sent).toHaveLength(0);
  });
});
