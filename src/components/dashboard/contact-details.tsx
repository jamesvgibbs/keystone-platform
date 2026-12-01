"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Id, Doc } from "../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { developmentFeaturesEnabled } from "@/lib/feature-readiness";
import { VerificationBadges } from "./verification-badges";
const ContactForm = dynamic(
  () => import("./contact-form").then((m) => m.ContactForm),
  { loading: () => <p role="status">Loading contact form…</p> },
);
const Timeline = dynamic(
  () => import("./communication-timeline").then((m) => m.CommunicationTimeline),
  { loading: () => <p role="status">Loading timeline…</p> },
);
const EmailCompose = dynamic(() =>
  import("./email-compose-modal").then((m) => m.EmailComposeModal),
);
const SMSCompose = dynamic(() =>
  import("./sms-compose-panel").then((m) => m.SMSComposePanel),
);
const date = (value?: number) =>
  value
    ? new Date(value).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "Not recorded";
function Person({
  name,
  email,
  phone,
  label,
}: {
  name: string;
  email?: string;
  phone?: string;
  label: string;
}) {
  return (
    <section className="min-w-0">
      <h3 className="break-words text-base font-semibold">{name}</h3>
      <p className="mb-3 mt-1 text-xs text-muted-foreground">{label}</p>
      {email ? (
        <a
          href={`mailto:${email}`}
          className="block break-all text-sm leading-7 hover:underline"
        >
          {email}
        </a>
      ) : (
        <p className="text-sm text-muted-foreground">No email recorded</p>
      )}
      {phone ? (
        <a
          href={`tel:${phone}`}
          className="block text-sm leading-7 hover:underline"
        >
          {phone}
        </a>
      ) : (
        <p className="text-sm text-muted-foreground">No phone recorded</p>
      )}
    </section>
  );
}
function Address({
  label,
  value,
}: {
  label: string;
  value?: Doc<"contacts">["mailingAddress"];
}) {
  return (
    <section className="min-w-0">
      <h3 className="mb-3 text-sm font-semibold">{label}</h3>
      {value ? (
        <p className="break-words text-sm leading-7">
          {value.street}
          <br />
          {[value.city, [value.state, value.zip].filter(Boolean).join(" ")]
            .filter(Boolean)
            .join(", ")}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">No address recorded</p>
      )}
    </section>
  );
}
function revealTaskTitle(input: HTMLInputElement | null) {
  if (!input) return;
  input.focus({ preventScroll: true });
  input.scrollIntoView?.({ block: "center", behavior: "instant" });
}

export function ContactDetails({ contactId }: { contactId: Id<"contacts"> }) {
  const router = useRouter();
  const { user } = useUser();
  const contact = useAuthedQuery(api.contacts.get, { id: contactId }) as
    | Doc<"contacts">
    | null
    | undefined;
  const org = useAuthedQuery(api.organizations.getCurrent, {});
  const member = useAuthedQuery(api.users.getCurrent, {});
  const canEdit = !!(
    org &&
    user &&
    (org.ownerId === user.id ||
      ["owner", "admin", "agent"].includes(member?.role ?? ""))
  );
  const [tab, setTab] = useState("household");
  const [editing, setEditing] = useState(false);
  const [compose, setCompose] = useState<"email" | "sms" | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [tag, setTag] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);
  const taskTitleInput = useRef<HTMLInputElement>(null);
  const openTask = () => {
    setTaskOpen(true);
    revealTaskTitle(taskTitleInput.current);
  };
  useEffect(() => {
    if (!taskOpen) return;
    revealTaskTitle(taskTitleInput.current);
  }, [taskOpen]);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDate, setTaskDate] = useState("");
  const notes = useAuthedQuery(api.communicationLog.listFiltered, {
    contactId,
    channel: "note",
  }) as Doc<"communications">[] | undefined;
  const tasks = useAuthedQuery(api.tasksCrud.list, {
    linkedContactId: contactId,
  }) as Doc<"tasks">[] | undefined;
  const activities = useAuthedQuery(
    api.contactActivity.listByContact,
    tab === "activity" ? { contactId, limit: 20 } : "skip",
  ) as Doc<"contactActivity">[] | undefined;
  const addNote = useMutation(api.communicationLog.addNote);
  const updateTags = useMutation(api.contacts.updateTags);
  const toggleUnsubscribe = useMutation(api.contacts.toggleUnsubscribe);
  const remove = useMutation(api.contacts.remove);
  const createTask = useMutation(api.tasksCrud.create);
  const updateTask = useMutation(api.tasksCrud.update);
  const pendingTasks = (tasks ?? [])
    .filter((t) => t.status !== "completed")
    .sort((a, b) => (a.dueDate ?? Infinity) - (b.dueDate ?? Infinity));
  const attempt = async (
    work: () => Promise<unknown>,
    success?: () => void,
  ) => {
    setSaving(true);
    try {
      await work();
      success?.();
    } catch {
      toast.error("The change could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  };
  if (contact === undefined)
    return (
      <p role="status" className="p-8 text-sm text-muted-foreground">
        Loading household…
      </p>
    );
  if (!contact)
    return (
      <div className="p-8">
        <h2 className="text-xl font-semibold">Contact not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          It may have been removed or belongs to a different workspace.
        </p>
        <Link
          href="/dashboard/contacts"
          className="mt-4 inline-block text-sm text-primary underline"
        >
          Return to contacts
        </Link>
      </div>
    );
  if (editing)
    return (
      <div className="p-5 sm:p-8">
        <h2 className="mb-6 text-xl font-semibold">Edit contact</h2>
        <ContactForm
          contact={contact}
          onSave={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      </div>
    );
  return (
    <div className="grid min-w-0 gap-8 xl:grid-cols-[minmax(0,1fr)_240px]">
      <article className="min-w-0">
        <div className="flex items-start gap-3">
          <div
            aria-hidden="true"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-accent text-base font-medium text-primary"
          >
            {contact.primaryName
              .split(" ")
              .map((s) => s[0])
              .join("")
              .slice(0, 2)}
          </div>
          <div className="min-w-0">
            <h2 className="break-words text-2xl font-semibold tracking-tight">
              {contact.primaryName}
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {contact.spouseName ? "Household · 2 people" : "Contact details"}
              {contact.source ? ` · ${contact.source}` : ""}
            </p>
          </div>
        </div>
        {contact.unsubscribed && (
          <p
            role="status"
            className="mt-5 rounded-md bg-warning-container p-3 text-sm text-warning"
          >
            Unsubscribed from marketing. Contact details remain available for
            reference.
          </p>
        )}
        {!canEdit && (
          <p className="mt-4 text-xs text-muted-foreground">Read-only access</p>
        )}
        <div className="mb-6 mt-5 flex flex-wrap gap-2 border-b pb-6">
          <Button variant="outline" disabled={!canEdit} onClick={() => setNoteOpen(true)}>
            Add note
          </Button>
          <Button
            variant="outline"
            disabled={!canEdit}
            aria-expanded={taskOpen}
            aria-controls="household-task"
            onClick={openTask}
          >
            Create task
          </Button>
          <Button
            variant="ghost"
            disabled={!canEdit}
            onClick={() => setEditing(true)}
          >
            Edit contact
          </Button>
        </div>
        {taskOpen && (
          <form
            id="household-task"
            className="mb-6 space-y-3 rounded-lg border bg-background p-3"
            onSubmit={(event) => {
              event.preventDefault();
              const due = taskDate ? new Date(taskDate).getTime() : undefined;
              if (due !== undefined && !Number.isFinite(due)) return;
              void attempt(
                () =>
                  createTask({
                    title: taskTitle.trim(),
                    linkedContactId: contactId,
                    dueDate: due,
                  }),
                () => {
                  setTaskOpen(false);
                  setTaskTitle("");
                  setTaskDate("");
                },
              );
            }}
          >
            <label className="block text-xs font-medium">
              Task title
              <Input
                ref={taskTitleInput}
                className="mt-1"
                value={taskTitle}
                required
                onChange={(e) => setTaskTitle(e.target.value)}
              />
            </label>
            <label className="block text-xs font-medium">
              Due date
              <Input
                type="datetime-local"
                className="mt-1"
                value={taskDate}
                onChange={(e) => setTaskDate(e.target.value)}
              />
            </label>
            <div className="flex gap-2">
              <Button
                type="submit"
                size="sm"
                disabled={saving || !taskTitle.trim() || !canEdit}
              >
                Save task
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setTaskOpen(false)}
              >
                Cancel
              </Button>
            </div>
          </form>
        )}
        <Tabs value={tab} onValueChange={(value) => setTab(String(value))}>
          {developmentFeaturesEnabled && (
            <div className="overflow-x-auto">
              <TabsList>
                <TabsTrigger value="household">Household</TabsTrigger>
                <TabsTrigger value="timeline">Timeline</TabsTrigger>
                <TabsTrigger value="activity">Activity</TabsTrigger>
                <TabsTrigger value="transactions">Transactions</TabsTrigger>
                <TabsTrigger value="documents">Documents</TabsTrigger>
              </TabsList>
            </div>
          )}
          <TabsContent value="household" className="space-y-6 pt-0">
            <div>
              <h3 className="mb-4 text-sm font-semibold">
                People & contact details
              </h3>
              <div className="grid gap-6 sm:grid-cols-2">
                <Person
                  name={contact.primaryName}
                  email={contact.primaryEmail}
                  phone={contact.primaryPhone}
                  label="Primary contact"
                />
                {(contact.spouseName ||
                  contact.spouseEmail ||
                  contact.spousePhone) && (
                  <Person
                    name={contact.spouseName ?? "Household member"}
                    email={contact.spouseEmail}
                    phone={contact.spousePhone}
                    label="Household member"
                  />
                )}
              </div>
            </div>
            <div className="grid gap-6 border-t pt-6 sm:grid-cols-2">
              <Address label="Mailing address" value={contact.mailingAddress} />
              <Address
                label="Secondary address"
                value={contact.secondaryAddress}
              />
            </div>
            <div className="flex flex-wrap gap-x-10 gap-y-4 border-t pt-5 text-sm">
              <div>
                <p className="mb-1 text-xs text-muted-foreground">
                  Last contacted
                </p>
                {date(contact.lastContactedAt)}
              </div>
              <div>
                <p className="mb-1 text-xs text-muted-foreground">Added</p>
                {date(contact.createdAt)}
              </div>
              {developmentFeaturesEnabled && (
                <div>
                  <p className="mb-1 text-xs text-muted-foreground">
                    Behavioral score
                  </p>
                  {contact.behavioralScore ?? "Not available"}
                </div>
              )}
            </div>
            {contact.notes && (
              <section className="border-t pt-6">
                <h3 className="mb-3 text-sm font-semibold">
                  Imported notes & additional details
                </h3>
                <p className="whitespace-pre-wrap break-words text-sm leading-7 text-muted-foreground">
                  {contact.notes}
                </p>
              </section>
            )}
            {canEdit && developmentFeaturesEnabled && (
              <VerificationBadges contactId={contactId} contact={contact} />
            )}
          </TabsContent>
          <TabsContent value="timeline" className="pt-6">
            {tab === "timeline" && <Timeline contactId={contactId} />}
          </TabsContent>
          <TabsContent value="activity" className="space-y-4 pt-6">
            {activities === undefined ? (
              <p role="status">Loading activity…</p>
            ) : activities.length ? (
              activities.map((item) => (
                <div key={item._id} className="border-b pb-3 text-sm">
                  <p className="font-medium">
                    {item.activityType.replaceAll("_", " ")}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {date(item.timestamp)}
                  </p>
                </div>
              ))
            ) : (
              <p className="text-muted-foreground">No activity recorded.</p>
            )}
          </TabsContent>
          <TabsContent value="transactions" className="pt-6">
            <p className="mb-3 text-sm text-muted-foreground">
              Manage linked transactions and their deadlines in the transaction
              workspace.
            </p>
            <Link
              className="text-sm text-primary underline"
              href="/dashboard/transactions"
            >
              Open transactions
            </Link>
          </TabsContent>
          <TabsContent value="documents" className="pt-6">
            <p className="mb-3 text-sm text-muted-foreground">
              Documents are stored with their transaction. Open the relevant
              transaction to view or upload files.
            </p>
            <Link
              className="text-sm text-primary underline"
              href="/dashboard/transactions"
            >
              Find a transaction
            </Link>
          </TabsContent>
        </Tabs>
      </article>
      <aside
        aria-label="Follow-up and notes"
        className="min-w-0 self-start border-t pt-6 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0"
      >
        <section>
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Next follow-up</h3>
            <Button
              variant="ghost"
              size="sm"
              disabled={!canEdit}
              aria-expanded={taskOpen}
              aria-controls="household-task"
              onClick={openTask}
            >
              Add task
            </Button>
          </div>
          {tasks === undefined ? (
            <p role="status" className="text-sm text-muted-foreground">
              Loading tasks…
            </p>
          ) : pendingTasks.length ? (
            pendingTasks.slice(0, 3).map((task) => (
              <label
                key={task._id}
                className="mb-4 flex items-start gap-2 text-sm"
              >
                <input
                  type="checkbox"
                  checked={task.status === "completed"}
                  className="mt-1"
                  aria-label={`Complete ${task.title}`}
                  disabled={!canEdit || saving}
                  onChange={() =>
                    void attempt(() =>
                      updateTask({ id: task._id, status: "completed" }),
                    )
                  }
                />
                <span className="min-w-0 break-words">
                  <span className="block font-medium">{task.title}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {task.dueDate
                      ? new Date(task.dueDate).toLocaleString(undefined, {
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })
                      : "No due date"}
                  </span>
                </span>
              </label>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">
              No follow-up scheduled.
            </p>
          )}
        </section>
        <section className="mt-6 border-t pt-5">
          <h3 className="mb-4 text-sm font-semibold">Recent notes</h3>
          {noteOpen && (
            <form
              className="mb-5 space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                void attempt(
                  () => addNote({ contactId, body: note.trim() }),
                  () => {
                    setNote("");
                    setNoteOpen(false);
                  },
                );
              }}
            >
              <label
                className="block text-xs font-medium"
                htmlFor="household-note"
              >
                Note
              </label>
              <Textarea
                id="household-note"
                autoFocus
                onFocus={(event) => event.currentTarget.scrollIntoView?.({ block: "center", behavior: "instant" })}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={4}
                required
              />
              <div className="flex gap-2">
                <Button
                  type="submit"
                  size="sm"
                  disabled={saving || !note.trim() || !canEdit}
                >
                  Save note
                </Button>
                <Button
                  variant="ghost"
                  type="button"
                  size="sm"
                  onClick={() => setNoteOpen(false)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}
          {notes === undefined ? (
            <p role="status" className="text-sm text-muted-foreground">
              Loading notes…
            </p>
          ) : notes.length ? (
            notes.slice(0, 3).map((item) => (
              <div key={item._id} className="mb-5 text-sm">
                <p className="mb-2 text-xs text-muted-foreground">
                  {date(item.createdAt)}
                </p>
                <p className="whitespace-pre-wrap break-words leading-6">
                  {item.body}
                </p>
              </div>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">No notes yet.</p>
          )}
        </section>
        {developmentFeaturesEnabled && (
          <section className="mt-6 space-y-2 border-t pt-5">
            <h3 className="mb-3 text-sm font-semibold">Communication</h3>
            <Button
              className="w-full justify-start"
              variant="outline"
              disabled={
                !canEdit || !contact.primaryEmail || !!contact.unsubscribed
              }
              onClick={() => setCompose("email")}
            >
              Compose email
            </Button>
            <Button
              className="w-full justify-start"
              variant="outline"
              disabled={
                !canEdit || !contact.primaryPhone || !!contact.unsubscribed
              }
              onClick={() => setCompose("sms")}
            >
              Compose SMS
            </Button>
            <Link
              className="block py-2 text-sm text-primary underline"
              href="/dashboard/showings"
            >
              Open showings
            </Link>
          </section>
        )}
        <section className="mt-6 border-t pt-5">
          <h3 className="mb-3 text-sm font-semibold">Tags</h3>
          <div className="flex flex-wrap gap-2">
            {contact.tags?.map((value) => (
              <span
                key={value}
                className="inline-flex max-w-full items-center gap-1 rounded-md bg-accent px-2 py-1 text-xs"
              >
                <span className="break-words">{value}</span>
                {canEdit && (
                  <button
                    type="button"
                    aria-label={`Remove ${value} tag`}
                    disabled={saving}
                    className="px-1"
                    onClick={() =>
                      void attempt(() =>
                        updateTags({
                          id: contactId,
                          tags: contact.tags?.filter((t) => t !== value) ?? [],
                        }),
                      )
                    }
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
          </div>
          {canEdit && (
            <form
              className="mt-3 flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (tag.trim())
                  void attempt(
                    () =>
                      updateTags({
                        id: contactId,
                        tags: [
                          ...new Set([...(contact.tags ?? []), tag.trim()]),
                        ],
                      }),
                    () => setTag(""),
                  );
              }}
            >
              <Input
                aria-label="New tag"
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                placeholder="Add tag"
              />
              <Button
                type="submit"
                variant="outline"
                size="sm"
                disabled={saving || !tag.trim()}
              >
                Add
              </Button>
            </form>
          )}
        </section>
        {canEdit && (
          <section className="mt-8 space-y-3 border-t pt-5">
            {developmentFeaturesEnabled && (
              <Button
                className="w-full justify-start"
                size="sm"
                variant="ghost"
                disabled={saving}
                onClick={() =>
                  void attempt(() => toggleUnsubscribe({ id: contactId }))
                }
              >
                {contact.unsubscribed
                  ? "Resubscribe to marketing"
                  : "Unsubscribe from marketing"}
              </Button>
            )}
            {confirmDelete ? (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  Remove this contact from the workspace?
                </p>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={saving}
                  onClick={() =>
                    void attempt(
                      () => remove({ id: contactId }),
                      () => router.push("/dashboard/contacts"),
                    )
                  }
                >
                  Confirm deletion
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <Button
                className="text-destructive"
                size="sm"
                variant="ghost"
                onClick={() => setConfirmDelete(true)}
              >
                Delete contact
              </Button>
            )}
          </section>
        )}
      </aside>
      {compose === "email" && contact.primaryEmail && (
        <EmailCompose
          contactId={contactId}
          contactEmail={contact.primaryEmail}
          spouseEmail={contact.spouseEmail}
          contactName={contact.primaryName}
          onClose={() => setCompose(null)}
        />
      )}
      {compose === "sms" && contact.primaryPhone && (
        <SMSCompose
          contactId={contactId}
          contactPhone={contact.primaryPhone}
          spousePhone={contact.spousePhone}
          contactName={contact.primaryName}
          onClose={() => setCompose(null)}
        />
      )}
    </div>
  );
}
