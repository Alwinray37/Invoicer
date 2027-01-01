/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as account from "../account.js";
import type * as brand from "../brand.js";
import type * as admin from "../admin.js";
import type * as clients from "../clients.js";
import type * as crons from "../crons.js";
import type * as email from "../email.js";
import type * as estimates from "../estimates.js";
import type * as importSupabase from "../importSupabase.js";
import type * as invoices from "../invoices.js";
import type * as jobs from "../jobs.js";
import type * as lib_access from "../lib/access.js";
import type * as lib_activity from "../lib/activity.js";
import type * as lib_admin from "../lib/admin.js";
import type * as lib_billing from "../lib/billing.js";
import type * as lib_book from "../lib/book.js";
import type * as lib_canSendEmail from "../lib/canSendEmail.js";
import type * as lib_clerk from "../lib/clerk.js";
import type * as lib_clients from "../lib/clients.js";
import type * as lib_defaults from "../lib/defaults.js";
import type * as lib_emailTemplate from "../lib/emailTemplate.js";
import type * as lib_erase from "../lib/erase.js";
import type * as lib_issue from "../lib/issue.js";
import type * as lib_look from "../lib/look.js";
import type * as lib_owned from "../lib/owned.js";
import type * as lib_share from "../lib/share.js";
import type * as lib_suspended from "../lib/suspended.js";
import type * as lib_text from "../lib/text.js";
import type * as notes from "../notes.js";
import type * as outbox from "../outbox.js";
import type * as payments from "../payments.js";
import type * as push from "../push.js";
import type * as pushSend from "../pushSend.js";
import type * as reminders from "../reminders.js";
import type * as share from "../share.js";
import type * as todos from "../todos.js";
import type * as workItems from "../workItems.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  account: typeof account;
  brand: typeof brand;
  admin: typeof admin;
  clients: typeof clients;
  crons: typeof crons;
  email: typeof email;
  estimates: typeof estimates;
  importSupabase: typeof importSupabase;
  invoices: typeof invoices;
  jobs: typeof jobs;
  "lib/access": typeof lib_access;
  "lib/activity": typeof lib_activity;
  "lib/admin": typeof lib_admin;
  "lib/billing": typeof lib_billing;
  "lib/book": typeof lib_book;
  "lib/canSendEmail": typeof lib_canSendEmail;
  "lib/clerk": typeof lib_clerk;
  "lib/clients": typeof lib_clients;
  "lib/defaults": typeof lib_defaults;
  "lib/emailTemplate": typeof lib_emailTemplate;
  "lib/erase": typeof lib_erase;
  "lib/issue": typeof lib_issue;
  "lib/look": typeof lib_look;
  "lib/owned": typeof lib_owned;
  "lib/share": typeof lib_share;
  "lib/suspended": typeof lib_suspended;
  "lib/text": typeof lib_text;
  notes: typeof notes;
  outbox: typeof outbox;
  payments: typeof payments;
  push: typeof push;
  pushSend: typeof pushSend;
  reminders: typeof reminders;
  share: typeof share;
  todos: typeof todos;
  workItems: typeof workItems;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
