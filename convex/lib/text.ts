import { ConvexError } from "convex/values";

export function checkLength(value: string, label: string, max: number) {
  if (value.length > max) throw new ConvexError(`That ${label} is too long.`);
  return value;
}

/** One plain address. Lists and "Name <address>" are refused on purpose. */
export function checkEmail(value: string) {
  const email = value.trim();
  if (email.length > 254 || !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(email)) {
    throw new ConvexError("Please enter a valid email address.");
  }
  return email;
}

export function formatMoney(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`; // imported jobs can hold any currency text
  }
}

/** "2027-01-12" → "January 12, 2027", whatever time zone the server is in. */
export function longDate(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function addDays(date: string, days: number) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}
