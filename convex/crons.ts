import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Morning in the US, afternoon in Europe, and the same date in both.
crons.daily("invoice reminders", { hourUTC: 17, minuteUTC: 0 }, internal.reminders.sweep, {});

export default crons;
