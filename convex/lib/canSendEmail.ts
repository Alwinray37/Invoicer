import { env } from "../_generated/server";

/**
 * Whether this account may send email from the app's own address.
 *
 * Accounts must be listed in EMAIL_ACCOUNTS (Clerk user ids, separated by
 * commas). Otherwise anyone who gets an account, or everyone if sign-up is
 * opened, could send mail from your domain.
 * "*" lets everyone send, within the daily limits.
 */
export function canSendEmail(owner: string) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) return false;
  const allowed = (env.EMAIL_ACCOUNTS ?? "").split(",").map((id) => id.trim());
  const userId = owner.slice(owner.lastIndexOf("|") + 1);
  return allowed.includes("*") || allowed.includes(userId);
}
