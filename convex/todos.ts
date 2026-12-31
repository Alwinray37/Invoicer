import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { requireJob, requireOwner } from "./lib/access";
import { checkDate, checkText } from "./lib/billing";
import { requireOwned } from "./lib/owned";
import { checkLength } from "./lib/text";

const fields = { text: v.string(), due_date: v.string() };

const check = (input: { text: string; due_date: string }) => ({
  text: checkLength(checkText(input.text, "to-do").trim(), "to-do", 500),
  due_date: input.due_date && checkDate(input.due_date),
});

export const add = mutation({
  args: { jobId: v.union(v.id("jobs"), v.null()), ...fields },
  returns: v.id("todos"),
  handler: async (ctx, { jobId, ...input }) => {
    const owner = await requireOwner(ctx);
    if (jobId) await requireJob(ctx, jobId);
    return await ctx.db.insert("todos", { owner, job_id: jobId, ...check(input), done: false });
  },
});

export const update = mutation({
  args: { todoId: v.id("todos"), ...fields },
  returns: v.null(),
  handler: async (ctx, { todoId, ...input }) => {
    const todo = await requireOwned(ctx, "todos", todoId);
    await ctx.db.patch(todo._id, check(input));
    return null;
  },
});

export const setDone = mutation({
  args: { todoId: v.id("todos"), done: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { todoId, done }) => {
    const todo = await requireOwned(ctx, "todos", todoId);
    await ctx.db.patch(todo._id, { done });
    return null;
  },
});

export const remove = mutation({
  args: { todoId: v.id("todos") },
  returns: v.null(),
  handler: async (ctx, { todoId }) => {
    const todo = await requireOwned(ctx, "todos", todoId);
    await ctx.db.delete(todo._id);
    return null;
  },
});
