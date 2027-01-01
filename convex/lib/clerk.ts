import { ConvexError } from "convex/values";
import { env } from "../_generated/server";

type Options = {
  query?: Record<string, string | number>;
  body?: Record<string, unknown>;
  /** What to answer when Clerk has no such record. Otherwise that is an error. */
  missing?: unknown;
};

/** One call to Clerk's Backend API. Only for actions that have checked for an admin. */
export async function clerk(method: "GET" | "POST" | "DELETE", path: string, options: Options = {}) {
  if (!env.CLERK_SECRET_KEY) throw new ConvexError("CLERK_SECRET_KEY isn't set on Convex yet.");
  const url = new URL(`https://api.clerk.com/v1${path}`);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    url.searchParams.set(key, String(value));
  }
  let response: Response;
  try {
    response = await fetch(url.toString(), {
      method,
      headers: {
        Authorization: `Bearer ${env.CLERK_SECRET_KEY}`,
        "Content-Type": "application/json",
      },
      ...(options.body && { body: JSON.stringify(options.body) }),
    });
  } catch {
    throw new ConvexError("Clerk could not be reached. Please try again.");
  }
  const body = await response.json().catch(() => null);
  if (response.ok) return body;
  if (response.status === 404 && "missing" in options) return options.missing;
  if (response.status === 401) throw new ConvexError("Clerk didn't accept CLERK_SECRET_KEY.");
  const problem = body?.errors?.[0];
  console.error("Clerk refused a request:", response.status, problem?.code);
  throw new ConvexError(problem?.long_message || problem?.message || "Clerk refused that.");
}

/** Ids go into a web address, so only let through what Clerk's own ids look like. */
export function checkClerkId(id: string, prefix: "user" | "inv") {
  if (!new RegExp(`^${prefix}_\\w+$`).test(id)) throw new ConvexError("That isn't a valid id.");
  return id;
}
