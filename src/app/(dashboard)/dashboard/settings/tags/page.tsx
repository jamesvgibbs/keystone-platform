"use client";

import { useCanEdit } from "@/hooks/use-can-edit";
import { useState } from "react";
import { useMutation } from "convex/react";
import { useAuthedQuery } from "@/hooks/use-authed-query";
import { api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import { TagBadge } from "@/components/shared/tag-badge";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";

export default function TagManagerPage() {
  const canEdit = useCanEdit();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const tags = useAuthedQuery(api.tags.list);
  const renameMutation = useMutation(api.tags.rename);
  const removeMutation = useMutation(api.tags.remove);

  const [editingTag, setEditingTag] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [deletingTag, setDeletingTag] = useState<string | null>(null);
  const [reassignTo, setReassignTo] = useState("none");

  const handleRename = async (oldName: string) => {
    if (!newName.trim() || newName === oldName) {
      setEditingTag(null);
      return;
    }
    setSaving(true);
    setError("");
    try {
      await renameMutation({ oldName, newName: newName.trim() });
      setEditingTag(null);
      setNewName("");
    } catch {
      setError("The tag could not be renamed. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (tagName: string) => {
    setSaving(true);
    setError("");
    try {
      await removeMutation({
        tagName,
        reassignTo: reassignTo !== "none" ? reassignTo : undefined,
      });
      setDeletingTag(null);
      setReassignTo("none");
    } catch {
      setError("The tag could not be removed. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  if (!tags) {
    return (
      <div className="p-6">
        <h1 className="font-sans text-2xl font-semibold text-on-surface">
          Tags
        </h1>
        <p className="mt-2 text-on-surface-variant">Loading...</p>
      </div>
    );
  }

  return (
    <div className="max-w-2xl">
      <h1 className="font-sans text-2xl font-semibold text-on-surface">Tags</h1>
      <p className="mt-1 text-sm text-on-surface-variant">
        Manage tags used to categorize contacts.
      </p>

      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}
      {!canEdit && (
        <p className="mt-4 text-sm text-muted-foreground">Read-only access</p>
      )}
      <fieldset disabled={!canEdit || saving} className="mt-6 space-y-2">
        {tags.map((tag: { name: string; count: number }) => (
          <div
            key={tag.name}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-container-lowest p-5"
          >
            <div className="flex items-center gap-3">
              <TagBadge name={tag.name} />
              <span className="text-sm text-on-surface-variant">
                {tag.count} {tag.count === 1 ? "contact" : "contacts"}
              </span>
            </div>

            <div className="flex gap-2">
              {editingTag === tag.name ? (
                <div className="flex items-center gap-2">
                  <Input
                    type="text"
                    aria-label="New tag name" value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="px-2 py-1"
                    placeholder="New name"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleRename(tag.name);
                      if (e.key === "Escape") setEditingTag(null);
                    }}
                  />
                  <Button size="sm" onClick={() => handleRename(tag.name)}>
                    Save
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setEditingTag(null)}
                  >
                    Cancel
                  </Button>
                </div>
              ) : deletingTag === tag.name ? (
                <div className="flex items-center gap-2">
                  <Select
                    value={reassignTo}
                    onValueChange={(v) => v !== null && setReassignTo(v)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="No reassignment" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No reassignment</SelectItem>
                      {tags
                        .filter((t: { name: string }) => t.name !== tag.name)
                        .map((t: { name: string }) => (
                          <SelectItem key={t.name} value={t.name}>
                            {t.name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => handleDelete(tag.name)}
                  >
                    Delete
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDeletingTag(null)}
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditingTag(tag.name);
                      setNewName(tag.name);
                    }}
                  >
                    Rename
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => { setReassignTo("none"); setDeletingTag(tag.name); }}
                  >
                    Delete
                  </Button>
                </>
              )}
            </div>
          </div>
        ))}
      </fieldset>
    </div>
  );
}
