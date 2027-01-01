import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Morning in the US, afternoon in Europe, and the same date in both.
crons.daily("invoice reminders", { hourUTC: 17, minuteUTC: 0 }, internal.reminders.sweep, {});

// The same hour, so the day is the same date for everyone it reaches.
crons.daily("morning notifications", { hourUTC: 17, minuteUTC: 0 }, internal.push.morning, {});

export default crons;
