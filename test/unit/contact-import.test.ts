import { describe, expect, it } from "vitest";
import { autoMapHeaders, mapContactRow, prepareImportRows } from "@/lib/contact-import";

describe("contact spreadsheet mapping", () => {
  it("preserves household names, both addresses, additional family details, and SOI tags", () => {
    const headers = ["First Name", "Last Name", "Family Member1-First Name", "Family Member1-Last Name", "Primary Email", " Other Phone", "Street Address(Mailing  Address)", "City(Mailing Address)", "Province(Mailing Address)", "Postal Code(Mailing Address)", "Secondary Mailing Address", "Secondary City", "Secondary State", "Secondary Zip", "Family Member2-First Name", "Other Email"];
    const row = ["Jane", "Example", "Alex", "Example", "jane@example.test", "555-1234", "1 Main St", "Boston", "MA", "2110", "2 Oak St", "Naples", "FL", "34102", "Sam", "other@example.test"];
    expect(mapContactRow(headers, row, autoMapHeaders(headers), "SOI")).toEqual({
      primaryName: "Jane Example", spouseName: "Alex Example", primaryEmail: "jane@example.test",
      mailingAddress: { street: "1 Main St", city: "Boston", state: "MA", zip: "02110" },
      secondaryAddress: { street: "2 Oak St", city: "Naples", state: "FL", zip: "34102" },
      tags: ["SOI"], notes: "Other Phone: 555-1234\nFamily Member2-First Name: Sam\nOther Email: other@example.test",
    });
  });
  it("rejects ambiguous headers and ignores formatted empty rows", () => {
    expect(() => prepareImportRows([["Name", "Name"], ["A", "B"]])).toThrow("unique");
    expect(prepareImportRows([["Name"], ["Jane"], ["", ""]]).rows).toHaveLength(1);
    expect(() => prepareImportRows([["Name"], ["Jane", "Lost data"]])).toThrow("more values");
  });
  it("does not force SOI onto later non-SOI imports", () => {
    expect(mapContactRow(["Name"], ["Jane"], { Name: "primaryName" }).tags).toBeUndefined();
  });
});

it("keeps alternate emails and phones in labeled notes", () => {
  const headers = ["Name", "Email", "Email Address", "Phone", "Mobile"];
  const contact = mapContactRow(headers, ["Sam", "sam@example.test", "other@example.test", "5550001", "5550002"], autoMapHeaders(headers));
  expect(contact.primaryEmail).toBe("sam@example.test");
  expect(contact.primaryPhone).toBe("5550001");
  expect(contact.notes).toBe("Email Address: other@example.test\nMobile: 5550002");
});
