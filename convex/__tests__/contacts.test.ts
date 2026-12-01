import { describe, it, expect } from "vitest";
import { api } from "../_generated/api";
import {
  createTestConvex,
  createTestOrg,
  createTestContact,
  makeIdentity,
} from "./helpers.test";

describe("contacts:create", () => {
  it("should create a contact and return it via list", async () => {
    const t = createTestConvex();

    const orgId = await createTestOrg(t, { clerkOrgId: "org_a" });

    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const contactId = await asOrgA.mutation(api.contacts.create, {
      primaryName: "Alice Johnson",
      primaryEmail: "alice@example.com",
      source: "website",
      tags: ["buyer"],
    });

    expect(contactId).toBeDefined();

    const contacts = await asOrgA.query(api.contacts.list, {});
    expect(contacts).toHaveLength(1);
    expect(contacts[0].primaryName).toBe("Alice Johnson");
    expect(contacts[0].primaryEmail).toBe("alice@example.com");
    expect(contacts[0].tags).toEqual(["buyer"]);
  });
});

describe("contacts:update", () => {
  it("should update a contact's fields", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const contactId = await asOrgA.mutation(api.contacts.create, {
      primaryName: "Bob Smith",
      primaryEmail: "bob@example.com",
    });

    await asOrgA.mutation(api.contacts.update, {
      id: contactId,
      primaryName: "Robert Smith",
      tags: ["seller"],
    });

    const updated = await asOrgA.query(api.contacts.get, { id: contactId });
    expect(updated).not.toBeNull();
    expect(updated!.primaryName).toBe("Robert Smith");
    expect(updated!.tags).toEqual(["seller"]);
  });
});

describe("contacts:remove", () => {
  it("should soft delete a contact so it is excluded from list", async () => {
    const t = createTestConvex();
    const orgId = await createTestOrg(t, { clerkOrgId: "org_a" });
    const asOrgA = t.withIdentity(makeIdentity("org_a"));

    const contactId = await asOrgA.mutation(api.contacts.create, {
      primaryName: "Carla Smith",
      primaryEmail: "carla@example.com",
    });

    // Verify it appears in list before deletion
    let contacts = await asOrgA.query(api.contacts.list, {});
    expect(contacts).toHaveLength(1);

    await asOrgA.mutation(api.contacts.remove, { id: contactId });

    // Should no longer appear in list
    contacts = await asOrgA.query(api.contacts.list, {});
    expect(contacts).toHaveLength(0);

    // get should return null for soft-deleted contacts
    const deleted = await asOrgA.query(api.contacts.get, { id: contactId });
    expect(deleted).toBeNull();
  });
});

describe("contacts:multi-tenant isolation", () => {
  it("Org A cannot see Org B contacts", async () => {
    const t = createTestConvex();

    const orgAId = await createTestOrg(t, {
      clerkOrgId: "org_a",
      name: "Org A",
      subdomain: "org-a",
    });
    const orgBId = await createTestOrg(t, {
      clerkOrgId: "org_b",
      name: "Org B",
      subdomain: "org-b",
    });

    const asOrgA = t.withIdentity(makeIdentity("org_a"));
    const asOrgB = t.withIdentity(makeIdentity("org_b"));

    // Create contacts in each org
    await asOrgA.mutation(api.contacts.create, {
      primaryName: "Org A Contact",
      primaryEmail: "a@example.com",
    });
    await asOrgB.mutation(api.contacts.create, {
      primaryName: "Org B Contact",
      primaryEmail: "b@example.com",
    });

    // Each org should only see their own contacts
    const orgAContacts = await asOrgA.query(api.contacts.list, {});
    expect(orgAContacts).toHaveLength(1);
    expect(orgAContacts[0].primaryName).toBe("Org A Contact");

    const orgBContacts = await asOrgB.query(api.contacts.list, {});
    expect(orgBContacts).toHaveLength(1);
    expect(orgBContacts[0].primaryName).toBe("Org B Contact");
  });

  it("Org A cannot get Org B contact by ID", async () => {
    const t = createTestConvex();

    await createTestOrg(t, {
      clerkOrgId: "org_a",
      name: "Org A",
      subdomain: "org-a",
    });
    const orgBId = await createTestOrg(t, {
      clerkOrgId: "org_b",
      name: "Org B",
      subdomain: "org-b",
    });

    const asOrgA = t.withIdentity(makeIdentity("org_a"));
    const asOrgB = t.withIdentity(makeIdentity("org_b"));

    const orgBContactId = await asOrgB.mutation(api.contacts.create, {
      primaryName: "Secret Contact",
      primaryEmail: "secret@example.com",
    });

    // Org A trying to get Org B's contact should return null
    const result = await asOrgA.query(api.contacts.get, { id: orgBContactId });
    expect(result).toBeNull();
  });

  it("Org A cannot update Org B contact", async () => {
    const t = createTestConvex();

    await createTestOrg(t, {
      clerkOrgId: "org_a",
      name: "Org A",
      subdomain: "org-a",
    });
    await createTestOrg(t, {
      clerkOrgId: "org_b",
      name: "Org B",
      subdomain: "org-b",
    });

    const asOrgA = t.withIdentity(makeIdentity("org_a"));
    const asOrgB = t.withIdentity(makeIdentity("org_b"));

    const orgBContactId = await asOrgB.mutation(api.contacts.create, {
      primaryName: "Secret Contact",
    });

    await expect(
      asOrgA.mutation(api.contacts.update, {
        id: orgBContactId,
        primaryName: "Hacked",
      })
    ).rejects.toThrow("Contact not found");
  });
});


it("clears explicitly emptied optional fields while preserving omitted fields and tenant ownership", async () => {
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "org_clear" });
  const owner = t.withIdentity(makeIdentity("org_clear"));
  const id = await owner.mutation(api.contacts.create, {
    primaryName: "Sample Contact", primaryEmail: "sample@example.test", spouseName: "Household Member",
    mailingAddress: { street: "1 Main", city: "Sample", state: "NY", zip: "10001" },
    source: "manual", tags: ["SOI"], notes: "Preserve me",
  });
  await owner.mutation(api.contacts.update, { id, clearFields: ["primaryEmail", "spouseName", "mailingAddress", "source"], tags: [] });
  const saved = await owner.query(api.contacts.get, { id });
  expect(saved?.primaryName).toBe("Sample Contact");
  expect(saved?.notes).toBe("Preserve me");
  expect(saved?.primaryEmail).toBeUndefined();
  expect(saved?.spouseName).toBeUndefined();
  expect(saved?.mailingAddress).toBeUndefined();
  expect(saved?.source).toBeUndefined();
  expect(saved?.tags).toEqual([]);
  await expect(owner.mutation(api.contacts.update, { id, notes: "New", clearFields: ["notes"] })).rejects.toThrow("Cannot set and clear");
  await createTestOrg(t, { clerkOrgId: "org_elsewhere" });
  await expect(t.withIdentity(makeIdentity("org_elsewhere")).mutation(api.contacts.update, { id, clearFields: ["notes"] })).rejects.toThrow("Contact not found");
});

it("clears task dates and descriptions without altering unrelated follow-up data", async () => {
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "org_task_clear" });
  const owner = t.withIdentity(makeIdentity("org_task_clear"));
  const contactId = await owner.mutation(api.contacts.create, { primaryName: "Sample" });
  const id = await owner.mutation(api.tasksCrud.create, { title: "Follow up", description: "Old", dueDate: 123, linkedContactId: contactId });
  await owner.mutation(api.tasksCrud.update, { id, clearFields: ["dueDate", "description"] });
  const [task] = await owner.query(api.tasksCrud.list, {});
  expect(task.dueDate).toBeUndefined(); expect(task.description).toBeUndefined();
  expect(task.linkedContactId).toBe(contactId); expect(task.title).toBe("Follow up");
});

it("advertises the optional-field-clearing contract for frontend release checks", async () => {
  const t = createTestConvex();
  const status = await t.query(api.release.status, {});
  expect(status.explicitFieldClearing).toBe(true);
});

it("refuses cross-organization task links and hides names on legacy links", async () => {
  const t = createTestConvex();
  await createTestOrg(t, { clerkOrgId: "task_owner" });
  await createTestOrg(t, { clerkOrgId: "contact_owner" });
  const owner = t.withIdentity(makeIdentity("task_owner"));
  const other = t.withIdentity(makeIdentity("contact_owner"));
  const linkedContactId = await other.mutation(api.contacts.create, { primaryName: "Private contact" });
  const id = await owner.mutation(api.tasksCrud.create, { title: "Follow up" });
  await expect(owner.mutation(api.tasksCrud.update, { id, linkedContactId })).rejects.toThrow("Linked record not found");
  await t.run(ctx => ctx.db.patch(id, { linkedContactId }));
  expect((await owner.query(api.tasksCrud.list, {}))[0].contactName).toBeUndefined();
});
