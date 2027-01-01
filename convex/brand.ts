import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalMutation, mutation } from "./_generated/server";
import { requireOwner } from "./lib/access";
import { findSettings, patchSettings } from "./lib/defaults";
import { checkLook, lookFields } from "./lib/look";

const MAX_LOGO = 400_000; // bytes. The website shrinks pictures well below this.
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export const save = mutation({
  args: { look: lookFields },
  returns: v.null(),
  handler: async (ctx, { look }) => {
    await patchSettings(ctx, await requireOwner(ctx), { look: checkLook(look) });
    return null;
  },
});

/**
 * Logos are public, because they are shown on invoices and in emails. Only a
 * PNG is accepted: unlike an SVG, it can't carry a script.
 */
export const saveLogo = action({
  args: { png: v.bytes() },
  returns: v.null(),
  handler: async (ctx, { png }) => {
    if (!(await ctx.auth.getUserIdentity())) throw new ConvexError("Please sign in again.");
    const start = new Uint8Array(png.slice(0, PNG.length));
    if (png.byteLength > MAX_LOGO || !PNG.every((byte, i) => start[i] === byte)) {
      throw new ConvexError("That picture can't be used as a logo.");
    }
    const logo = await ctx.storage.store(new Blob([png], { type: "image/png" }));
    try {
      await ctx.runMutation(internal.brand.setLogo, { logo });
    } catch (error) {
      await ctx.storage.delete(logo); // or it would stay public with no owner
      throw error;
    }
    return null;
  },
});

export const setLogo = internalMutation({
  args: { logo: v.id("_storage") },
  returns: v.null(),
  handler: async (ctx, { logo }) => {
    const owner = await requireOwner(ctx);
    const old = (await findSettings(ctx, owner))?.logo;
    await patchSettings(ctx, owner, { logo });
    if (old) await ctx.storage.delete(old);
    return null;
  },
});

export const removeLogo = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const owner = await requireOwner(ctx);
    const old = (await findSettings(ctx, owner))?.logo;
    if (!old) return null;
    await patchSettings(ctx, owner, { logo: undefined });
    await ctx.storage.delete(old);
    return null;
  },
});
