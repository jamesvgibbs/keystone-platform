"use client";

import { useCanEdit } from "@/hooks/use-can-edit";
import { toast } from "sonner";
import { developmentFeaturesEnabled } from "@/lib/feature-readiness";
import { useState } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import type { Doc, Id } from "../../../../../convex/_generated/dataModel";
import { api } from "../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  ArrowLeft,
  CheckSquare,
  User,
  Building2,
  Trash2,
} from "lucide-react";

type Task = Doc<"tasks"> & {
  contactName?: string;
  transactionAddress?: string;
};

const STATUS_FILTERS = [
  { value: "all", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "in_progress", label: "In Progress" },
  { value: "completed", label: "Completed" },
];

const PRIORITY_FILTERS = [
  { value: "all", label: "All" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

const PRIORITY_STYLES: Record<string, string> = {
  high: "bg-error-container text-error",
  medium: "bg-warning-container text-warning",
  low: "bg-surface-container-highest text-on-surface-variant",
};

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-info-container text-info",
  in_progress: "bg-warning-container text-warning",
  completed: "bg-success-container text-success",
};

function formatDate(ts?: number) {
  return ts
    ? new Date(ts).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      })
    : "—";
}

export default function TasksPage() {
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);

  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [now] = useState(() => Date.now());

  const tasks = useAuthedQuery(api.tasksCrud.list, {
    status: statusFilter !== "all" ? statusFilter : undefined,
    priority: priorityFilter !== "all" ? priorityFilter : undefined,
    search: search || undefined,
  });

  const canEdit = useCanEdit();
  const [pending, setPending] = useState(false);
  const saveChange = async (work: () => Promise<unknown>) => {
    setPending(true);
    try {
      await work();
    } catch {
      toast.error("The task could not be updated. Please try again.");
    } finally {
      setPending(false);
    }
  };

  const updateTask = useMutation(api.tasksCrud.update);
  const removeTask = useMutation(api.tasksCrud.remove);

  const isOverdue = (task: Task) =>
    task.status !== "completed" && task.dueDate && task.dueDate < now;

  const isDueSoon = (task: Task) =>
    task.status !== "completed" &&
    task.dueDate &&
    task.dueDate >= now &&
    task.dueDate < now + 3 * 86400000;

  if (showCreate || editingTask) {
    return (
      <div className="mx-auto max-w-2xl">
        <button
          type="button"
          onClick={() => {
            setShowCreate(false);
            setEditingTask(null);
          }}
          className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-primary"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} /> Back to Tasks
        </button>
        <TaskForm
          task={editingTask ?? undefined}
          onSave={() => {
            setShowCreate(false);
            setEditingTask(null);
          }}
          onCancel={() => {
            setShowCreate(false);
            setEditingTask(null);
          }}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-10">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl font-semibold  text-primary">
            Task Manager
          </h1>
          <p className="mt-1 text-on-surface-variant">
            Stay on top of deadlines and follow-ups.
          </p>
        </div>
        <Button
          disabled={!canEdit || pending}
          onClick={() => setShowCreate(true)}
          className="rounded-md bg-primary px-6 py-3 text-on-primary shadow-sm gap-2"
        >
          <Plus className="h-4 w-4" strokeWidth={2} /> New Task
        </Button>
      </div>

      {/* Filters */}
      <div className="space-y-4 rounded-xl bg-surface-container-low p-6">
        {/* Search */}
        <Input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search tasks..."
          className="w-full rounded-md border-none bg-surface-container-lowest pl-4 pr-4 py-2.5 text-sm focus:ring-2 focus:ring-primary"
        />

        {/* Pills row */}
        <div className="flex flex-wrap items-center gap-6">
          {/* Status pills */}
          <div className="flex flex-wrap gap-2">
            <span className="text-xs font-medium text-on-surface-variant mr-1 self-center">
              Status
            </span>
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                onClick={() => setStatusFilter(f.value)}
                className={`rounded-md px-5 py-2 text-xs font-semibold  tracking-normal transition-colors ${statusFilter === f.value ? "bg-primary text-on-primary shadow-md" : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest"}`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Priority pills */}
          <div className="flex flex-wrap gap-2">
            <span className="text-xs font-medium text-on-surface-variant mr-1 self-center">
              Priority
            </span>
            {PRIORITY_FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                onClick={() => setPriorityFilter(f.value)}
                className={`rounded-md px-5 py-2 text-xs font-semibold  tracking-normal transition-colors ${priorityFilter === f.value ? "bg-primary text-on-primary shadow-md" : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest"}`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Task list */}
      <div className="space-y-2">
        {tasks?.map((task: Task) => (
          <div
            key={task._id}
            onClick={(e) => {
              const target = e.target as HTMLElement;
              if (
                target.closest(
                  'button, [role="checkbox"], [data-slot="select"], [data-slot="select-trigger"], [data-slot="select-content"], [data-slot="select-item"]',
                )
              )
                return;
              if (canEdit) setEditingTask(task);
            }}
            className={`group flex cursor-pointer flex-wrap items-center gap-3 sm:gap-4 rounded-xl border px-6 py-4 transition-colors ${
              isOverdue(task)
                ? "border-error/30 bg-error-container/20"
                : isDueSoon(task)
                  ? "border-warning/30 bg-warning-container/20"
                  : "border-border bg-surface-container-lowest hover:bg-surface-container-low/50"
            }`}
          >
            {/* Checkbox */}
            <Checkbox
              id={`task-${task._id}`}
              aria-label={`Complete ${task.title}`}
              checked={task.status === "completed"}
              disabled={!canEdit || pending}
              onCheckedChange={(checked) =>
                void saveChange(() =>
                  updateTask({
                    id: task._id,
                    status: checked === true ? "completed" : "pending",
                  }),
                )
              }
              className="shrink-0"
            />

            {/* Content */}
            <div className="min-w-0 basis-[calc(100%-3rem)] sm:flex-1 sm:basis-auto">
              <p
                className={`text-sm font-semibold ${task.status === "completed" ? "line-through text-on-surface-variant" : "text-on-surface"}`}
              >
                <button
                  type="button"
                  className="text-left hover:underline"
                  disabled={!canEdit}
                  onClick={() => setEditingTask(task)}
                >
                  {task.title}
                </button>
              </p>
              {task.description && (
                <p className="mt-0.5 text-xs text-on-surface-variant truncate">
                  {task.description}
                </p>
              )}
              <div className="mt-1.5 flex flex-wrap gap-3 text-xs text-on-surface-variant">
                {task.contactName && (
                  <span className="flex items-center gap-1">
                    <User className="h-3 w-3" strokeWidth={1.5} />{" "}
                    {task.contactName}
                  </span>
                )}
                {task.transactionAddress && (
                  <span className="flex items-center gap-1">
                    <Building2 className="h-3 w-3" strokeWidth={1.5} />{" "}
                    {task.transactionAddress}
                  </span>
                )}
              </div>
            </div>

            {/* Badges */}
            <div className="flex items-center gap-2 shrink-0">
              {task.priority && (
                <span
                  className={`rounded-md px-3 py-1 text-[10px] font-semibold  tracking-normal ${PRIORITY_STYLES[task.priority] ?? ""}`}
                >
                  {task.priority}
                </span>
              )}
              <span
                className={`rounded-md px-3 py-1 text-[10px] font-semibold  tracking-normal ${STATUS_STYLES[task.status] ?? ""}`}
              >
                {task.status.replace("_", " ")}
              </span>
            </div>

            {/* Due date */}
            {task.dueDate && (
              <div
                className={`shrink-0 text-right ${isOverdue(task) ? "text-error" : isDueSoon(task) ? "text-warning" : "text-on-surface-variant"}`}
              >
                <p className="text-xs font-medium">
                  {formatDate(task.dueDate)}
                </p>
                {isOverdue(task) && (
                  <p className="text-[10px] font-semibold">OVERDUE</p>
                )}
              </div>
            )}

            {/* Quick status & delete */}
            {task.status !== "completed" && (
              <Select
                disabled={!canEdit || pending}
                value={task.status}
                onValueChange={(v) =>
                  v !== null &&
                  void saveChange(() =>
                    updateTask({ id: task._id, status: v as Task["status"] }),
                  )
                }
              >
                <SelectTrigger
                  aria-label={`Status for ${task.title}`}
                  className="w-28 shrink-0 rounded-lg border-border bg-surface-container-lowest text-xs"
                >
                  <SelectValue>{task.status.replaceAll("_", " ")}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="in_progress">In Progress</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                </SelectContent>
              </Select>
            )}

            <Button
              aria-label={`Delete ${task.title}`}
              variant="ghost"
              size="sm"
              disabled={!canEdit || pending}
              onClick={() => {
                if (window.confirm("Delete this task?"))
                  void saveChange(() => removeTask({ id: task._id }));
              }}
              className="shrink-0 text-error hover:text-error rounded-md p-2"
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.5} />
            </Button>
          </div>
        ))}

        {tasks?.length === 0 && (
          <div className="flex flex-col items-center py-20 text-center">
            <CheckSquare
              className="h-12 w-12 text-on-surface-variant/30 mb-4"
              strokeWidth={1}
            />
            <h3 className="font-sans text-2xl font-semibold text-primary">
              All Clear
            </h3>
            <p className="mt-2 text-on-surface-variant">
              No tasks found. Create one to get started.
            </p>
          </div>
        )}
        {tasks === undefined && (
          <p className="py-12 text-center text-on-surface-variant">
            Loading...
          </p>
        )}
      </div>
    </div>
  );
}

// ─── Inline Task Form ─────────────────────────

function TaskForm({
  task,
  onSave,
  onCancel,
}: {
  task?: Task;
  onSave: () => void;
  onCancel: () => void;
}) {
  const contacts = useAuthedQuery(api.contacts.list, {});
  const transactions = useAuthedQuery(
    api.transactions.list,
    developmentFeaturesEnabled ? {} : "skip",
  );
  const createTask = useMutation(api.tasksCrud.create);
  const updateTask = useMutation(api.tasksCrud.update);

  const [title, setTitle] = useState(task?.title ?? "");
  const [description, setDescription] = useState(task?.description ?? "");
  const [dueDate, setDueDate] = useState(
    task?.dueDate
      ? [
          new Date(task.dueDate).getFullYear(),
          String(new Date(task.dueDate).getMonth() + 1).padStart(2, "0"),
          String(new Date(task.dueDate).getDate()).padStart(2, "0"),
        ].join("-")
      : "",
  );
  const [priority, setPriority] = useState<"low" | "medium" | "high">(
    task?.priority ?? "medium",
  );
  const [linkedContactId, setLinkedContactId] = useState(
    task?.linkedContactId ?? "none",
  );
  const [linkedTransactionId, setLinkedTransactionId] = useState(
    task?.linkedTransactionId ?? "none",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isEdit = !!task;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError("Title is required.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (isEdit) {
        await updateTask({
          id: task._id,
          clearFields: [
            ...(!dueDate && task.dueDate !== undefined
              ? ["dueDate" as const]
              : []),
            ...(!description && task.description !== undefined
              ? ["description" as const]
              : []),
            ...(linkedContactId === "none" && task.linkedContactId
              ? ["linkedContactId" as const]
              : []),
            ...(linkedTransactionId === "none" && task.linkedTransactionId
              ? ["linkedTransactionId" as const]
              : []),
          ],
          title: title.trim(),
          description: description || undefined,
          dueDate: dueDate
            ? new Date(`${dueDate}T23:59:59`).getTime()
            : undefined,
          priority,

          linkedContactId:
            linkedContactId !== "none"
              ? (linkedContactId as Id<"contacts">)
              : undefined,

          linkedTransactionId:
            linkedTransactionId !== "none"
              ? (linkedTransactionId as Id<"transactions">)
              : undefined,
        });
      } else {
        await createTask({
          title: title.trim(),
          description: description || undefined,
          dueDate: dueDate
            ? new Date(`${dueDate}T23:59:59`).getTime()
            : undefined,
          priority,

          linkedContactId:
            linkedContactId !== "none"
              ? (linkedContactId as Id<"contacts">)
              : undefined,

          linkedTransactionId:
            linkedTransactionId !== "none"
              ? (linkedTransactionId as Id<"transactions">)
              : undefined,
        });
      }
      onSave();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Failed to ${isEdit ? "update" : "create"} task`,
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <h1 className="font-sans text-3xl font-semibold  text-primary">
        {isEdit ? "Edit Task" : "New Task"}
      </h1>
      {error && (
        <div className="rounded-xl border border-error bg-error-container p-4 text-sm text-on-error-container">
          {error}
        </div>
      )}
      <div>
        <Label
          htmlFor="task-title"
          className="text-xs font-medium text-on-surface-variant mb-2 block"
        >
          Title *
        </Label>
        <Input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          id="task-title"
          placeholder="Task title..."
          required
          className="rounded-xl border-outline-variant/30"
        />
      </div>
      <div>
        <Label
          htmlFor="task-description"
          className="text-xs font-medium text-on-surface-variant mb-2 block"
        >
          Description
        </Label>
        <Textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          id="task-description"
          placeholder="Optional..."
          className="rounded-xl border-outline-variant/30"
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <Label
            htmlFor="task-due"
            className="text-xs font-medium text-on-surface-variant mb-2 block"
          >
            Due Date
          </Label>
          <Input
            id="task-due"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="rounded-xl border-outline-variant/30"
          />
        </div>
        <div>
          <Label className="text-xs font-medium text-on-surface-variant mb-2 block">
            Priority
          </Label>
          <Select
            items={[
              { value: "low", label: "Low" },
              { value: "medium", label: "Medium" },
              { value: "high", label: "High" },
            ]}
            value={priority}
            onValueChange={(v) =>
              v !== null && setPriority(v as "low" | "medium" | "high")
            }
          >
            <SelectTrigger
              aria-label="Priority"
              className="rounded-xl border-outline-variant/30"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="low">Low</SelectItem>
              <SelectItem value="medium">Medium</SelectItem>
              <SelectItem value="high">High</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {(
          <div>
            <Label className="text-xs font-medium text-on-surface-variant mb-2 block">
              Link Contact
            </Label>
            <Select
              items={[
                { value: "none", label: "None" },
                ...(contacts ?? []).map((c: Doc<"contacts">) => ({
                  value: c._id,
                  label: c.primaryName,
                })),
              ]}
              value={linkedContactId}
              onValueChange={(v) => v !== null && setLinkedContactId(v)}
            >
              <SelectTrigger
                aria-label="Link contact"
                className="rounded-xl border-outline-variant/30"
              >
                <SelectValue placeholder="None" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>

                {contacts?.map((c: Doc<"contacts">) => (
                  <SelectItem key={c._id} value={c._id}>
                    {c.primaryName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {developmentFeaturesEnabled && (
          <div>
            <Label className="text-xs font-medium text-on-surface-variant mb-2 block">
              Link Transaction
            </Label>
            <Select
              items={[
                { value: "none", label: "None" },
                ...(transactions ?? []).map((t: Doc<"transactions">) => ({
                  value: t._id,
                  label: t.propertyAddress,
                })),
              ]}
              value={linkedTransactionId}
              onValueChange={(v) => v !== null && setLinkedTransactionId(v)}
            >
              <SelectTrigger
                aria-label="Link transaction"
                className="rounded-xl border-outline-variant/30"
              >
                <SelectValue placeholder="None" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>

                {transactions?.map((t: Doc<"transactions">) => (
                  <SelectItem key={t._id} value={t._id}>
                    {t.propertyAddress}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
      <div className="flex gap-3">
        <Button
          type="submit"
          disabled={saving}
          className="rounded-md bg-primary px-8 py-3 text-on-primary shadow-sm"
        >
          {saving
            ? isEdit
              ? "Updating..."
              : "Creating..."
            : isEdit
              ? "Update Task"
              : "Create Task"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={onCancel}
          className="rounded-md px-6 py-3"
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
