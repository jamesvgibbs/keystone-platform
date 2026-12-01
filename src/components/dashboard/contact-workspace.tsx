"use client";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import { ArrowDownUp, Plus, Upload } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { NativeSelect } from "@/components/ui/native-select";
import { developmentFeaturesEnabled } from "@/lib/feature-readiness";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ContactDetails } from "./contact-details";
const ContactForm = dynamic(
  () => import("./contact-form").then((m) => m.ContactForm),
  { loading: () => <p role="status">Loading contact form…</p> },
);
const PAGE_SIZE = 25;
const SOURCES = [
  ["all", "All sources"],
  ["website", "Website"],
  ["openHouse", "Open house"],
  ["referral", "Referral"],
  ["socialMedia", "Social media"],
  ["manual", "Manual"],
  ["other", "Other"],
] as const;
type Sort = "name" | "createdAt" | "lastContactedAt" | "behavioralScore";
export function ContactWorkspace({
  selectedId,
}: {
  selectedId?: Id<"contacts">;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const { user } = useUser();
  const [search, setSearch] = useState(params.get("search") ?? "");
  const [source, setSource] = useState(params.get("source") ?? "all");
  const [sort, setSort] = useState<Sort>(() => {
    const value = params.get("sort");
    return value === "createdAt" || value === "lastContactedAt" || (developmentFeaturesEnabled && value === "behavioralScore") ? value : "name";
  });
  const [descending, setDescending] = useState(params.get("order") === "desc");
  const [page, setPage] = useState(() => Math.max(0, Number.parseInt(params.get("page") ?? "0", 10) || 0));
  const [creating, setCreating] = useState(params.get("new") === "true");
  const org = useAuthedQuery(api.organizations.getCurrent, {});
  const member = useAuthedQuery(api.users.getCurrent, {});
  const writable = !!(
    org &&
    user &&
    (org.ownerId === user.id ||
      ["owner", "admin", "agent"].includes(member?.role ?? ""))
  );
  const contacts = useAuthedQuery(api.contacts.list, {
    search: search.trim() || undefined,
    source: source !== "all" ? source : undefined,
  }) as Doc<"contacts">[] | undefined;
  const sorted = useMemo(
    () =>
      [...(contacts ?? [])].sort((a, b) => {
        const result =
          sort === "name"
            ? a.primaryName.localeCompare(b.primaryName)
            : (a[sort] ?? 0) - (b[sort] ?? 0);
        return descending ? -result : result;
      }),
    [contacts, sort, descending],
  );
  const safePage = Math.min(
    page,
    Math.max(0, Math.ceil(sorted.length / PAGE_SIZE) - 1),
  );
  const rows = sorted.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const active = selectedId ?? rows[0]?._id;
  const query = new URLSearchParams();
  if (search) query.set("search", search);
  if (source !== "all") query.set("source", source);
  if (sort !== "name") query.set("sort", sort);
  if (descending) query.set("order", "desc");
  if (page) query.set("page", String(page));
  const queryString = query.size ? `?${query.toString()}` : "";
  const closeForm = () => {
    setCreating(false);
    if (params.get("new") === "true") {
      router.replace(`/dashboard/contacts${queryString}`, { scroll: false });
    }
  };
  return (
    <div className="w-full min-w-0">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">Contacts</h1>
            {contacts !== undefined && (
              <span className="text-sm text-muted-foreground">
                {sorted.length} contacts
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Your people, households, and next steps.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {writable ? (
            <Link
              href="/dashboard/contacts/import"
              className="inline-flex min-h-10 items-center gap-2 rounded-md border px-4 text-sm font-medium hover:bg-accent"
            >
              <Upload className="h-4 w-4" />
              Import Contacts
            </Link>
          ) : (
            <Button variant="outline" disabled>
              Import Contacts
            </Button>
          )}
          <Button disabled={!writable} onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" />
            Add Contact
          </Button>
        </div>
      </div>
      <div className="grid min-w-0 gap-6 border-t pt-6 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-8">
        <aside
          aria-label="Contact index"
          className={`min-w-0 self-start overflow-hidden rounded-lg border bg-background ${selectedId || creating ? "hidden lg:block" : ""}`}
        >
          <div className="space-y-3 border-b p-4">
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Search contacts…"
              aria-label="Search contacts"
            />
            <div className="grid grid-cols-2 gap-2">
              <NativeSelect
                aria-label="Contact source"
                value={source}
                onChange={(e) => {
                  setSource(e.target.value);
                  setPage(0);
                }}
                className="w-full text-base sm:text-sm"
              >
                {SOURCES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </NativeSelect>
              <NativeSelect
                aria-label="Sort contacts"
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value as Sort);
                  setPage(0);
                }}
                className="w-full text-base sm:text-sm"
              >
                <option value="name">Name</option>
                <option value="createdAt">Date added</option>
                <option value="lastContactedAt">Last contact</option>
                {developmentFeaturesEnabled && (
                  <option value="behavioralScore">Score</option>
                )}
              </NativeSelect>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>All contacts</span>
              <button
                aria-label="Reverse contact sort order"
                className="inline-flex items-center gap-1 rounded p-1 hover:text-primary"
                onClick={() => setDescending((value) => !value)}
              >
                <ArrowDownUp className="h-3 w-3" />
                {descending ? "Descending" : "Ascending"}
              </button>
            </div>
          </div>
          <div className="max-h-[60vh] overflow-y-auto lg:max-h-[calc(100dvh-24rem)] lg:min-h-64">
            {contacts === undefined ? (
              <p role="status" className="p-5 text-sm text-muted-foreground">
                Loading contacts…
              </p>
            ) : rows.length ? (
              rows.map((contact) => (
                <Link
                  key={contact._id}
                  href={`/dashboard/contacts/${contact._id}${queryString}`}
                  aria-current={active === contact._id ? "page" : undefined}
                  className="block border-b border-border/50 px-4 py-3 text-sm hover:bg-surface-container-low focus-visible:relative aria-[current=page]:bg-accent"
                >
                  <span className="block break-words font-semibold">
                    {contact.primaryName}
                  </span>
                  <span className="mt-1 block truncate text-xs text-muted-foreground">
                    {contact.spouseName ??
                      contact.primaryEmail ??
                      contact.primaryPhone ??
                      "Contact details"}
                  </span>
                  {contact.tags?.length ? (
                    <span className="mt-1.5 block truncate text-xs text-muted-foreground">
                      {contact.tags.join(" · ")}
                    </span>
                  ) : null}
                </Link>
              ))
            ) : (
              <p className="p-5 text-sm text-muted-foreground">
                {search || source !== "all"
                  ? "No matching contacts. Try another search or source."
                  : "No contacts yet. Add a contact or import your list."}
              </p>
            )}
          </div>
          <div className="space-y-3 border-t p-4">
            <p className="text-xs text-muted-foreground">
              {sorted.length
                ? `${safePage * PAGE_SIZE + 1}–${Math.min((safePage + 1) * PAGE_SIZE, sorted.length)} of ${sorted.length}`
                : "0 contacts"}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={safePage === 0}
                onClick={() => setPage((value) => Math.max(0, value - 1))}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={(safePage + 1) * PAGE_SIZE >= sorted.length}
                onClick={() => setPage((value) => value + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </aside>
        <div
          className={`min-w-0 ${!selectedId && !creating ? "hidden lg:block" : ""}`}
        >
          {selectedId && (
            <Link
              href={`/dashboard/contacts${queryString}`}
              className="block border-b px-5 py-3 text-sm text-primary underline lg:hidden"
            >
              Back to contacts
            </Link>
          )}
          {creating ? (
            <div className="p-5 sm:p-8">
              <h2 className="mb-6 text-xl font-semibold">New Contact</h2>
              {writable ? (
                <ContactForm onSave={closeForm} onCancel={closeForm} />
              ) : (
                <p className="text-sm text-muted-foreground">
                  Your role does not allow editing contacts.
                </p>
              )}
            </div>
          ) : active ? (
            <ContactDetails key={active} contactId={active} />
          ) : (
            <div className="p-8">
              <h2 className="text-xl font-semibold">
                Your relationships start here
              </h2>
              <p className="mt-3 max-w-md text-sm leading-6 text-muted-foreground">
                Add a contact or import a list to keep household details,
                mailing addresses, and communication history together.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
