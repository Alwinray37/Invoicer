import type { TestConvexForDataModel } from "convex-test";
import { api } from "./_generated/api";
import type { DataModel, Id } from "./_generated/dataModel";

// Shared by the test files. The two dots in this file's name keep Convex from
// deploying it.

type Session = TestConvexForDataModel<DataModel>;

export const newClient = {
  name: "Harbor Dental",
  contact_name: "Priya Nair",
  email: "priya@harbor.example",
  phone: "",
  address: "18 Wharf Road",
  hourly_rate: null,
  terms_days: null,
};

export const settings = {
  business_name: "Ray's Studio",
  email: "ray@studio.example",
  address: "1 Main Street",
  payment_details: "Account 123",
  terms_days: 14,
  next_invoice_number: "",
  next_estimate_number: "",
  currency: "USD",
  billing_type: "hourly" as const,
  hourly_rate: 95,
  remind_on_due: false,
  remind_weekly: false,
  notify_opened: false,
};

export const device = {
  name: "iPhone",
  endpoint: "https://web.push.apple.com/one",
  p256dh: `B${"a".repeat(86)}`,
  auth: "a".repeat(22),
};

export const estimateForm = {
  estimate_number: "207",
  items: [
    { description: "Design", amount: 600 },
    { description: "Build", amount: 1250.5 },
  ],
  good_until: "2027-02-10",
  terms: "Half now, half at the end.",
};

export const invoiceForm = {
  invoice_number: "1042",
  issued_date: "2026-12-29",
  due_date: "2027-01-12",
  payable_to: "Ray's Studio",
  payable_details: "Account 123",
  notes: "",
};

/** A client with one hourly job, and one of everything on it. */
export async function setupCrm(user: Session) {
  const clientId = await user.mutation(api.clients.create, newClient);
  const jobId = await user.mutation(api.jobs.create, {
    name: "Website redesign",
    clientId,
    client_name: "",
    client_email: "",
    client_address: "",
    billing_type: "hourly",
    hourly_rate: 95,
    currency: "USD",
    status: "lead",
    note: "Six treatments",
  });
  const work = { jobId, date: "2026-12-21", hours: 2, amount: 0 };
  const billedItem = await user.mutation(api.workItems.add, { ...work, description: "Design" });
  const openItem = await user.mutation(api.workItems.add, { ...work, description: "Build" });
  const draftId = await user.mutation(api.invoices.create, {
    ...invoiceForm,
    jobId,
    itemIds: [billedItem],
    draft: true,
  });
  const estimateId = await user.mutation(api.estimates.create, { jobId, ...estimateForm });
  const todoId = await user.mutation(api.todos.add, { jobId, text: "Call", due_date: "" });
  const dashboard = await user.query(api.jobs.dashboard, { jobId });
  const noteId = dashboard!.activity[0]._id;
  return { clientId, jobId, billedItem, openItem, draftId, estimateId, todoId, noteId };
}

type Crm = {
  [K in keyof Awaited<ReturnType<typeof setupCrm>>]: Awaited<ReturnType<typeof setupCrm>>[K];
};

/** Every function that takes the id of something, called by `user` on `crm`. */
export function crmCalls(user: Pick<Session, "query" | "mutation" | "action">, crm: Crm) {
  const { clientId, jobId, billedItem, draftId, estimateId, todoId, noteId } = crm;
  const jobEdit = {
    name: "x",
    due_date: "",
    billing_type: "hourly" as const,
    hourly_rate: 1,
    currency: "USD",
    estimate_amount: null,
    estimate_hours: null,
  };
  const mail = { to: "a@b.example", subject: "x", message: "x", pdf: null };
  const calls: Record<string, () => Promise<unknown>> = {
    "clients.history": () => user.query(api.clients.history, { clientId }),
    "clients.update": () => user.mutation(api.clients.update, { clientId, ...newClient }),
    "clients.remove": () => user.mutation(api.clients.remove, { clientId }),
    "jobs.update": () =>
      user.mutation(api.jobs.update, { jobId, clientId: null as Id<"clients"> | null, ...jobEdit }),
    "jobs.setStatus": () =>
      user.mutation(api.jobs.setStatus, { jobId, status: "done", today: "2026-12-31" }),
    "todos.add": () => user.mutation(api.todos.add, { jobId, text: "x", due_date: "" }),
    "todos.update": () => user.mutation(api.todos.update, { todoId, text: "x", due_date: "" }),
    "todos.setDone": () => user.mutation(api.todos.setDone, { todoId, done: true }),
    "todos.remove": () => user.mutation(api.todos.remove, { todoId }),
    "notes.add": () => user.mutation(api.notes.add, { jobId, text: "x" }),
    "notes.remove": () => user.mutation(api.notes.remove, { activityId: noteId }),
    "estimates.get": () => user.query(api.estimates.get, { estimateId }),
    "estimates.create": () => user.mutation(api.estimates.create, { jobId, ...estimateForm }),
    "estimates.update": () => user.mutation(api.estimates.update, { estimateId, ...estimateForm }),
    "estimates.markSent": () => user.mutation(api.estimates.markSent, { estimateId }),
    "estimates.accept": () =>
      user.mutation(api.estimates.accept, { estimateId, deposit: true, today: "2026-12-31" }),
    "estimates.remove": () => user.mutation(api.estimates.remove, { estimateId }),
    "invoices.updateDraft": () =>
      user.mutation(api.invoices.updateDraft, {
        invoiceId: draftId,
        itemIds: [billedItem],
        ...invoiceForm,
      }),
    "invoices.markSent": () =>
      user.mutation(api.invoices.markSent, { invoiceId: draftId, kind: "invoice" }),
    "invoices.removeDraft": () => user.mutation(api.invoices.removeDraft, { invoiceId: draftId }),
    "email.send": () => user.action(api.email.send, { kind: "invoice", id: draftId, ...mail }),
    "share.link": () => user.action(api.share.link, { kind: "estimate", id: estimateId }),
    "share.turnOff": () =>
      user.mutation(api.share.turnOff, { document: { kind: "invoice", id: draftId } }),
  };
  return calls;
}

/** Every public function on the admin page. */
export const adminCalls = (
  user: Pick<Session, "query" | "action">,
): Record<string, () => Promise<unknown>> => ({
  health: () => user.query(api.admin.health, { since: 0 }),
  users: () => user.action(api.admin.users, { search: "", offset: 0 }),
  activity: () => user.action(api.admin.activity, { since: 0 }),
  invitations: () => user.action(api.admin.invitations, {}),
  invite: () => user.action(api.admin.invite, { email: "new@shop.example", send: true }),
  cancelInvitation: () => user.action(api.admin.cancelInvitation, { id: "inv_1" }),
  setSuspended: () => user.action(api.admin.setSuspended, { id: "user_sam", suspended: true }),
  removeUser: () => user.action(api.admin.removeUser, { id: "user_sam" }),
});
