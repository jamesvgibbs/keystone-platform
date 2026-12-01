"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { type Id } from "../../../convex/_generated/dataModel";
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
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";

type Source =
  | "website"
  | "openHouse"
  | "referral"
  | "socialMedia"
  | "manual"
  | "other";

interface Address {
  street: string;
  city: string;
  state: string;
  zip: string;
}

const EMPTY_ADDRESS: Address = { street: "", city: "", state: "", zip: "" };

const SOURCES: { value: Source; label: string }[] = [
  { value: "website", label: "Website" },
  { value: "openHouse", label: "Open House" },
  { value: "referral", label: "Referral" },
  { value: "socialMedia", label: "Social Media" },
  { value: "manual", label: "Manual" },
  { value: "other", label: "Other" },
];

interface ContactFormProps {
  contact?: {
    _id: Id<"contacts">;
    primaryName: string;
    spouseName?: string;
    primaryPhone?: string;
    spousePhone?: string;
    primaryEmail?: string;
    spouseEmail?: string;
    mailingAddress?: Address;
    secondaryAddress?: Address;
    source?: Source;
    tags?: string[];
    notes?: string;
  };
  onSave?: () => void;
  onCancel?: () => void;
}

function AddressFields({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Address;
  onChange: (address: Address) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{label}</legend>
      <Input
        type="text"
        aria-label={`${label} street`}
        value={value.street}
        onChange={(e) => onChange({ ...value, street: e.target.value })}
        placeholder="Street"
      />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        <Input
          type="text"
          aria-label={`${label} city`}
          value={value.city}
          onChange={(e) => onChange({ ...value, city: e.target.value })}
          placeholder="City"
        />
        <Input
          type="text"
          aria-label={`${label} state`}
          value={value.state}
          onChange={(e) => onChange({ ...value, state: e.target.value })}
          placeholder="State"
        />
        <Input
          type="text"
          aria-label={`${label} zip`}
          value={value.zip}
          onChange={(e) => onChange({ ...value, zip: e.target.value })}
          placeholder="ZIP"
        />
      </div>
    </fieldset>
  );
}

export function ContactForm({ contact, onSave, onCancel }: ContactFormProps) {
  const createContact = useMutation(api.contacts.create);
  const updateContact = useMutation(api.contacts.update);

  const [initialContact] = useState(contact);
  const [primaryName, setPrimaryName] = useState(contact?.primaryName ?? "");
  const [spouseName, setSpouseName] = useState(contact?.spouseName ?? "");
  const [primaryPhone, setPrimaryPhone] = useState(contact?.primaryPhone ?? "");
  const [spousePhone, setSpousePhone] = useState(contact?.spousePhone ?? "");
  const [primaryEmail, setPrimaryEmail] = useState(contact?.primaryEmail ?? "");
  const [spouseEmail, setSpouseEmail] = useState(contact?.spouseEmail ?? "");
  const [mailingAddress, setMailingAddress] = useState<Address>(
    contact?.mailingAddress ?? { ...EMPTY_ADDRESS },
  );
  const [secondaryAddress, setSecondaryAddress] = useState<Address>(
    contact?.secondaryAddress ?? { ...EMPTY_ADDRESS },
  );
  const [source, setSource] = useState<Source | "none">(
    contact?.source ?? "none",
  );
  const [tags, setTags] = useState<string[]>(contact?.tags ?? []);
  const [newTag, setNewTag] = useState("");
  const [notes, setNotes] = useState(contact?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAddTag = () => {
    const tag = newTag.trim();
    if (tag && !tags.includes(tag)) {
      setTags([...tags, tag]);
    }
    setNewTag("");
  };

  const handleRemoveTag = (tag: string) => {
    setTags(tags.filter((t) => t !== tag));
  };

  const isValidEmail = (email: string) =>
    !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  const hasAddressContent = (addr: Address) =>
    addr.street || addr.city || addr.state || addr.zip;

  const handleSave = async () => {
    if (!primaryName.trim()) {
      setError("Primary name is required");
      return;
    }
    if (!isValidEmail(primaryEmail)) {
      setError("Invalid email format");
      return;
    }
    if (!isValidEmail(spouseEmail)) {
      setError("Invalid household member email format");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const data = {
        primaryName: primaryName.trim(),
        spouseName: spouseName.trim() || undefined,
        primaryPhone: primaryPhone.trim() || undefined,
        spousePhone: spousePhone.trim() || undefined,
        primaryEmail: primaryEmail.trim() || undefined,
        spouseEmail: spouseEmail.trim() || undefined,
        mailingAddress: hasAddressContent(mailingAddress)
          ? mailingAddress
          : undefined,
        secondaryAddress: hasAddressContent(secondaryAddress)
          ? secondaryAddress
          : undefined,
        source: (source !== "none" ? source : undefined) as Source | undefined,
        tags,
        notes: notes.trim() || undefined,
      };

      if (contact) {
        const optionalFields = [
          "spouseName",
          "primaryPhone",
          "spousePhone",
          "primaryEmail",
          "spouseEmail",
          "mailingAddress",
          "secondaryAddress",
          "source",
          "notes",
        ] as const;
        const clearFields = optionalFields.filter(
          (field) => data[field] === undefined && initialContact?.[field] !== undefined,
        );
        await updateContact({
          id: contact._id,
          ...data,
          ...(clearFields.length ? { clearFields } : {}),
        });
      } else {
        await createContact(data);
      }
      onSave?.();
    } catch {
      setError("The contact could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <p className="rounded bg-red-50 p-3 text-sm text-error">{error}</p>
      )}

      {/* Names */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <Label htmlFor="contact-primary-name">
            Primary Name <span className="text-red-500">*</span>
          </Label>
          <Input
            type="text"
            id="contact-primary-name"
            value={primaryName}
            onChange={(e) => setPrimaryName(e.target.value)}
            className="mt-1"
            required
          />
        </div>
        <div>
          <Label htmlFor="contact-household-name">Household member name</Label>
          <Input
            type="text"
            id="contact-household-name"
            value={spouseName}
            onChange={(e) => setSpouseName(e.target.value)}
            className="mt-1"
          />
        </div>
      </div>

      {/* Phone */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <Label htmlFor="contact-primary-phone">Primary Phone</Label>
          <Input
            type="tel"
            id="contact-primary-phone"
            value={primaryPhone}
            onChange={(e) => setPrimaryPhone(e.target.value)}
            className="mt-1"
          />
        </div>
        <div>
          <Label htmlFor="contact-household-phone">
            Household member phone
          </Label>
          <Input
            type="tel"
            id="contact-household-phone"
            value={spousePhone}
            onChange={(e) => setSpousePhone(e.target.value)}
            className="mt-1"
          />
        </div>
      </div>

      {/* Email */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <Label htmlFor="contact-primary-email">Primary Email</Label>
          <Input
            type="email"
            id="contact-primary-email"
            value={primaryEmail}
            onChange={(e) => setPrimaryEmail(e.target.value)}
            className="mt-1"
          />
        </div>
        <div>
          <Label htmlFor="contact-household-email">
            Household member email
          </Label>
          <Input
            type="email"
            id="contact-household-email"
            value={spouseEmail}
            onChange={(e) => setSpouseEmail(e.target.value)}
            className="mt-1"
          />
        </div>
      </div>

      {/* Addresses */}
      <AddressFields
        label="Mailing Address"
        value={mailingAddress}
        onChange={setMailingAddress}
      />
      <AddressFields
        label="Secondary Address"
        value={secondaryAddress}
        onChange={setSecondaryAddress}
      />

      {/* Source */}
      <div>
        <Label id="contact-source-label">Source</Label>
        <Select
          items={[{ value: "none", label: "Select source..." }, ...SOURCES]}
          value={source}
          onValueChange={(v) => v !== null && setSource(v as Source | "none")}
        >
          <SelectTrigger
            aria-labelledby="contact-source-label"
            className="mt-1 w-full"
          >
            <SelectValue placeholder="Select source..." />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Select source...</SelectItem>
            {SOURCES.map((s) => (
              <SelectItem key={s.value} value={s.value}>
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Tags */}
      <div>
        <Label>Tags</Label>
        <div className="mt-1 flex flex-wrap gap-1">
          {tags.map((tag) => (
            <Tooltip key={tag}>
              <TooltipTrigger>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleRemoveTag(tag)}
                  className="group p-0 h-auto"
                >
                  <TagBadge name={tag} />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Click to remove</TooltipContent>
            </Tooltip>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <Input
            type="text"
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddTag();
              }
            }}
            className="flex-1"
            placeholder="Add tag..."
          />
          <Button size="sm" variant="outline" onClick={handleAddTag}>
            Add
          </Button>
        </div>
      </div>

      {/* Notes */}
      <div>
        <Label htmlFor="contact-notes">Notes</Label>
        <Textarea
          id="contact-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="mt-1 w-full rounded-md border px-3 py-2 text-sm"
          rows={3}
        />
      </div>

      {/* Actions */}
      <div className="flex gap-2">
        <Button onClick={handleSave} disabled={saving}>
          {saving ? "Saving..." : contact ? "Update Contact" : "Create Contact"}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}
