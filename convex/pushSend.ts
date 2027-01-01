"use node";

import { v } from "convex/values";
import { sendNotification } from "web-push";
import { internal } from "./_generated/api";
import { env, internalAction } from "./_generated/server";
import { appUrl } from "./lib/share";

const DAY = 24 * 60 * 60; // seconds to keep trying a phone that is switched off

/** Sends one notification to all of a user's devices. */
export const send = internalAction({
  args: {
    owner: v.string(),
    title: v.string(),
    body: v.string(),
    path: v.string(), // the screen to open
    tag: v.string(), // a newer notification with the same tag replaces this one
  },
  returns: v.null(),
  handler: async (ctx, { owner, title, body, path, tag }) => {
    if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return null;
    const vapidDetails = {
      subject: new URL(appUrl()).origin,
      publicKey: env.VAPID_PUBLIC_KEY,
      privateKey: env.VAPID_PRIVATE_KEY,
    };
    const message = JSON.stringify({ title: title.slice(0, 120), body: body.slice(0, 200), path, tag });
    const devices: { endpoint: string; p256dh: string; auth: string }[] = await ctx.runQuery(
      internal.push.targets,
      { owner },
    );
    await Promise.all(
      devices.map(async ({ endpoint, p256dh, auth }) => {
        try {
          await sendNotification({ endpoint, keys: { p256dh, auth } }, message, {
            vapidDetails,
            TTL: DAY,
            timeout: 10_000,
          });
        } catch (error) {
          const code = (error as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) {
            await ctx.runMutation(internal.push.forget, { endpoint });
          } else {
            console.error("Notification not sent:", code ?? "no answer");
          }
        }
      }),
    );
    return null;
  },
});
