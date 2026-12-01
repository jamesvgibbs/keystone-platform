import { mutation } from "./_generated/server";
import { type Doc } from "./_generated/dataModel";
import { v } from "convex/values";
import { getWritableOrg } from "./auth";

const addressValidator = v.object({ street: v.string(), city: v.string(), state: v.string(), zip: v.string() });
const emailKey = (email?: string) => email?.trim().toLowerCase();
const phoneKey = (phone?: string) => {
  const digits = phone?.replace(/\D/g, "");
  return digits?.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
};

/**
 * Import a batch of contacts with duplicate detection.
 */
export const importBatch = mutation({
  args: {
    contacts: v.array(
      v.object({
        primaryName: v.string(),
        spouseName: v.optional(v.string()),
        primaryPhone: v.optional(v.string()),
        spousePhone: v.optional(v.string()),
        primaryEmail: v.optional(v.string()),
        spouseEmail: v.optional(v.string()),
        mailingAddress: v.optional(addressValidator),
        secondaryAddress: v.optional(addressValidator),
        source: v.optional(v.string()),
        tags: v.optional(v.array(v.string())),
        notes: v.optional(v.string()),
      })
    ),
    duplicateAction: v.union(
      v.literal("skip"),
      v.literal("merge"),
      v.literal("overwrite")
    ),
  },
  handler: async (ctx, args) => {
    const { org } = await getWritableOrg(ctx);

    if (args.contacts.length > 100) throw new Error("Import at most 100 contacts per batch");

    // Load existing contacts for duplicate detection
    const existing = await ctx.db
      .query("contacts")
      .withIndex("by_organizationId", (q) =>
        q.eq("organizationId", org._id)
      )
      .collect();

    const existingByEmail = new Map<string, Doc<"contacts">>();
    const existingByPhone = new Map<string, Doc<"contacts">>();
    const existingByMailingIdentity = new Map<string, Doc<"contacts">>();
    const mailingIdentity = (contact: { primaryName: string; mailingAddress?: { street: string; city: string; state: string; zip: string } }) => {
      const address = contact.mailingAddress;
      if (!address?.street.trim() || !address.zip.trim()) return undefined;
      return JSON.stringify([contact.primaryName, address.street, address.city, address.state, address.zip].map((value) => value.trim().toLowerCase().replace(/\s+/g, " ")));
    };
    const indexContact = (contact: Doc<"contacts">) => {
      const email = emailKey(contact.primaryEmail);
      const phone = phoneKey(contact.primaryPhone);
      if (email) existingByEmail.set(email, contact);
      if (phone) existingByPhone.set(phone, contact);
      const mailingKey = mailingIdentity(contact);
      if (!email && !phone && mailingKey) existingByMailingIdentity.set(mailingKey, contact);
    };
    for (const contact of existing) if (!contact.deletedAt) indexContact(contact);

    let created = 0;
    let skipped = 0;
    let merged = 0;
    const errors: string[] = [];

    for (const contact of args.contacts) {
      try {
        if (!contact.primaryName.trim()) {
          errors.push(`Skipped row: missing primary name`);
          skipped++;
          continue;
        }

        // Check for duplicates
        const dupeByEmail = contact.primaryEmail
          ? existingByEmail.get(emailKey(contact.primaryEmail) ?? "")
          : undefined;
        const dupeByPhone = contact.primaryPhone
          ? existingByPhone.get(phoneKey(contact.primaryPhone) ?? "")
          : undefined;
        if (dupeByEmail && dupeByPhone && dupeByEmail._id !== dupeByPhone._id) {
          errors.push("Skipped row: email and phone match different existing contacts; review manually");
          skipped++;
          continue;
        }
        const mailingKey = mailingIdentity(contact);
        const dupeByMailing = !emailKey(contact.primaryEmail) && !phoneKey(contact.primaryPhone) && mailingKey
          ? existingByMailingIdentity.get(mailingKey) : undefined;
        const dupe = dupeByEmail ?? dupeByPhone ?? dupeByMailing;

        if (dupe) {
          if (args.duplicateAction === "skip") {
            skipped++;
            continue;
          }

          if (
            args.duplicateAction === "merge" ||
            args.duplicateAction === "overwrite"
          ) {
            // Merge: only update fields that are currently empty
            // Overwrite: replace all fields
            const patch: Partial<Doc<"contacts">> = {};

            if (args.duplicateAction === "overwrite") {
              patch.primaryName = contact.primaryName.trim();
            }

            const fieldsToMerge = [
              "spouseName",
              "primaryPhone",
              "spousePhone",
              "primaryEmail",
              "spouseEmail",
              "notes",
            ] as const;

            for (const field of fieldsToMerge) {
              const newVal = contact[field];
              if (newVal) {
                if (
                  args.duplicateAction === "overwrite" ||
                  !dupe[field]
                ) {
                  patch[field] = field === "primaryEmail" ? emailKey(newVal) : newVal.trim();
                }
              }
            }

            for (const field of ["mailingAddress", "secondaryAddress"] as const) {
              if (contact[field]) {
                const current = dupe[field];
                const incoming = contact[field];
                patch[field] = args.duplicateAction === "overwrite" || !current ? incoming : {
                  street: current.street || incoming.street,
                  city: current.city || incoming.city,
                  state: current.state || incoming.state,
                  zip: current.zip || incoming.zip,
                };
              }
            }
            // Merge tags
            if (contact.tags && contact.tags.length > 0) {
              const existingTags = dupe.tags ?? [];
              patch.tags = [...new Set([...existingTags, ...contact.tags])];
            }

            if (Object.keys(patch).length > 0) {
              await ctx.db.patch(dupe._id, patch);
              // Refresh the lookup after each write, including duplicate rows in this batch.
              for (const [key, value] of existingByEmail) if (value._id === dupe._id) existingByEmail.delete(key);
              for (const [key, value] of existingByPhone) if (value._id === dupe._id) existingByPhone.delete(key);
              for (const [key, value] of existingByMailingIdentity) if (value._id === dupe._id) existingByMailingIdentity.delete(key);
              indexContact({ ...dupe, ...patch });
            }
            merged++;
            continue;
          }
        }

        // Create new contact
        const sourceValue = contact.source;
        const validSources = [
          "website",
          "openHouse",
          "referral",
          "socialMedia",
          "manual",
          "other",
        ];

        const id = await ctx.db.insert("contacts", {
          organizationId: org._id,
          primaryName: contact.primaryName.trim(),
          spouseName: contact.spouseName?.trim() || undefined,
          primaryPhone: contact.primaryPhone?.trim() || undefined,
          spousePhone: contact.spousePhone?.trim() || undefined,
          primaryEmail: emailKey(contact.primaryEmail) || undefined,
          spouseEmail: contact.spouseEmail?.trim() || undefined,
          mailingAddress: contact.mailingAddress,
          secondaryAddress: contact.secondaryAddress,
          source: sourceValue && validSources.includes(sourceValue)
            ? sourceValue as Doc<"contacts">["source"]
            : undefined,
          tags: contact.tags,
          notes: contact.notes?.trim() || undefined,
          createdAt: Date.now(),
        });
        const inserted = await ctx.db.get(id);
        if (inserted) indexContact(inserted);
        created++;
      } catch (err) {
        errors.push(
          `Error importing ${contact.primaryName}: ${err instanceof Error ? err.message : "Unknown error"}`
        );
      }
    }

    return { created, skipped, merged, errors };
  },
});
