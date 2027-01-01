import { v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import schema from "../schema";
import { DEFAULT_LOOK } from "./look";

/** Jobs from before statuses existed count as active. */
export const statusOf = (job: Doc<"jobs">) => job.status ?? "active";

/** What the Settings form saves. The rest has screens of its own. */
export const settingsFields = schema.tables.settings.validator.omit(
  "owner",
  "look",
  "logo",
  "push_opened",
  "push_morning",
);

const EMPTY_SETTINGS = {
  business_name: "",
  email: "",
  address: "",
  payment_details: "",
  terms_days: 14,
  next_invoice_number: "",
  next_estimate_number: "",
  currency: "USD",
  billing_type: "hourly" as const,
  hourly_rate: 0,
  // Off until the user asks: these email real clients.
  remind_on_due: false,
  remind_weekly: false,
  notify_opened: false,
};

export async function findSettings(ctx: QueryCtx | MutationCtx, owner: string) {
  return await ctx.db
    .query("settings")
    .withIndex("by_owner", (q) => q.eq("owner", owner))
    .unique();
}

/** The user's settings with every gap filled in. */
export async function loadSettings(ctx: QueryCtx | MutationCtx, owner: string) {
  const row = await findSettings(ctx, owner);
  if (!row) return EMPTY_SETTINGS;
  const { _id, _creationTime, owner: _, look, logo, push_opened, push_morning, ...settings } = row;
  return settings;
}

/** The colors, fonts and invoice template, with a link to the logo or "". */
export async function loadLook(ctx: QueryCtx | MutationCtx, owner: string) {
  const row = await findSettings(ctx, owner);
  return {
    ...DEFAULT_LOOK,
    ...row?.look,
    logo_url: (row?.logo && (await ctx.storage.getUrl(row.logo))) || "",
  };
}

/** Changes some settings, and starts the user's row if they have none yet. */
export async function patchSettings(
  ctx: MutationCtx,
  owner: string,
  fields: Partial<Omit<Doc<"settings">, "_id" | "_creationTime" | "owner">>,
) {
  const row = await findSettings(ctx, owner);
  if (row) await ctx.db.patch(row._id, fields);
  else await ctx.db.insert("settings", { ...EMPTY_SETTINGS, owner, ...fields });
}

/** "1045" → "1046", "INV-0099" → "INV-0100". Text without digits gets "-2". */
export function nextNumber(value: string) {
  const match = value.match(/^(.*?)(\d+)(\D*)$/s);
  if (!match) return `${value}-2`;
  const [, before, digits, after] = match;
  return before + (BigInt(digits) + 1n).toString().padStart(digits.length, "0") + after;
}

export const docFields = <
  T extends
    | "jobs"
    | "clients"
    | "work_items"
    | "invoices"
    | "payments"
    | "estimates"
    | "todos"
    | "activity",
>(
  table: T,
) => ({ _id: v.id(table), _creationTime: v.number() });
