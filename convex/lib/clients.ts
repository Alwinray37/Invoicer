import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { checkNumber, checkOptionalText, checkText, MAX_LINE } from "./billing";
import { checkEmail } from "./text";

type ClientInput = {
  name: string;
  contact_name: string;
  email: string;
  phone: string;
  address: string;
  hourly_rate: number | null;
  terms_days: number | null;
};

export function checkClient(input: ClientInput): ClientInput {
  const { terms_days } = input;
  if (
    terms_days !== null &&
    (!Number.isInteger(terms_days) || terms_days < 0 || terms_days > 365)
  ) {
    throw new ConvexError("Please enter valid payment terms.");
  }
  return {
    name: checkText(input.name, "client name", MAX_LINE).trim(),
    contact_name: checkOptionalText(input.contact_name.trim(), "contact name", MAX_LINE),
    email: input.email.trim() && checkEmail(input.email),
    phone: checkOptionalText(input.phone.trim(), "phone number", 50),
    address: checkOptionalText(input.address.trim(), "address", 1000),
    hourly_rate: input.hourly_rate === null ? null : checkNumber(input.hourly_rate, "rate"),
    terms_days,
  };
}

export async function insertClient(ctx: MutationCtx, owner: string, input: ClientInput) {
  return await ctx.db.insert("clients", { ...checkClient(input), owner, last_contact: null });
}

/** Client names on jobs were typed by hand, so ignore case and spacing. */
const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Links every job that only has typed client details to a client record, making
 * the record if that name is new.
 */
export async function linkClients(ctx: MutationCtx, owner: string) {
  const loose = await ctx.db
    .query("jobs")
    .withIndex("by_owner_and_client_id", (q) => q.eq("owner", owner).eq("client_id", undefined))
    .order("desc")
    .collect();
  const groups = new Map<string, Doc<"jobs">[]>();
  for (const job of loose) {
    const key = nameKey(job.client_name);
    if (key) groups.set(key, [...(groups.get(key) ?? []), job]);
  }
  if (groups.size === 0) return;

  const clients = await ctx.db
    .query("clients")
    .withIndex("by_owner", (q) => q.eq("owner", owner))
    .collect();
  const byName = new Map<string, Id<"clients">>(clients.map((c) => [nameKey(c.name), c._id]));

  for (const [key, jobs] of groups) {
    // Newest job first, so the latest details win.
    const latest = (field: "client_email" | "client_address") =>
      jobs.find((job) => job[field].trim())?.[field] ?? "";
    // Inserted as typed. Old rows may break today's rules, and must not block sign-in.
    const clientId =
      byName.get(key) ??
      (await ctx.db.insert("clients", {
        owner,
        name: jobs[0].client_name.trim(),
        contact_name: "",
        email: latest("client_email"),
        phone: "",
        address: latest("client_address"),
        hourly_rate: null,
        terms_days: null,
        last_contact: null,
      }));
    for (const job of jobs) await ctx.db.patch(job._id, { client_id: clientId });
  }
}
