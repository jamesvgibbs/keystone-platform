export const CONTACT_FIELDS = [
  { value: "__skip__", label: "— Skip —" },
  { value: "primaryName", label: "Primary Name / First Name" },
  { value: "lastName", label: "Last Name" },
  { value: "spouseName", label: "Household Member / First Name" },
  { value: "spouseLastName", label: "Household Member Last Name" },
  { value: "primaryPhone", label: "Primary Phone" },
  { value: "spousePhone", label: "Household Member Phone" },
  { value: "primaryEmail", label: "Primary Email" },
  { value: "spouseEmail", label: "Household Member Email" },
  { value: "mailingStreet", label: "Mailing Street" },
  { value: "mailingCity", label: "Mailing City" },
  { value: "mailingState", label: "Mailing State" },
  { value: "mailingZip", label: "Mailing ZIP" },
  { value: "secondaryStreet", label: "Secondary Street" },
  { value: "secondaryCity", label: "Secondary City" },
  { value: "secondaryState", label: "Secondary State" },
  { value: "secondaryZip", label: "Secondary ZIP" },
  { value: "source", label: "Source" },
  { value: "tags", label: "Tags" },
  { value: "notes", label: "Notes / Additional Family Details" },
] as const;

const AUTO_MAP: Record<string, string> = {
  name: "primaryName", "first name": "primaryName", "full name": "primaryName",
  "primary name": "primaryName", "last name": "lastName",
  spouse: "spouseName", "spouse name": "spouseName",
  "family member1-first name": "spouseName", "family member1-last name": "spouseLastName",
  phone: "primaryPhone", "primary phone": "primaryPhone", "phone number": "primaryPhone", mobile: "primaryPhone",
  "spouse phone": "spousePhone", "family member1-phone": "spousePhone",
  email: "primaryEmail", "primary email": "primaryEmail", "email address": "primaryEmail",
  "spouse email": "spouseEmail", "family member1-email": "spouseEmail",
  "street address(mailing address)": "mailingStreet", "mailing street": "mailingStreet",
  "city(mailing address)": "mailingCity", "mailing city": "mailingCity",
  "province(mailing address)": "mailingState", "mailing state": "mailingState",
  "postal code(mailing address)": "mailingZip", "mailing zip": "mailingZip",
  "secondary mailing address": "secondaryStreet", "secondary city": "secondaryCity",
  "secondary state": "secondaryState", "secondary zip": "secondaryZip",
  source: "source", tags: "tags", notes: "notes", comments: "notes",
  "other email": "notes", "other phone": "notes", "family member1-other email": "notes",
  "family member1-other phone": "notes", "family member2-first name": "notes",
  "family member2-last name": "notes", "family member2-email": "notes",
};

export function autoMapHeaders(headers: string[]): Record<string, string> {
  return Object.fromEntries(headers.map((header) => [header,
    AUTO_MAP[header.toLowerCase().trim().replace(/\s+/g, " ")] ?? "__skip__",
  ]));
}

type Address = { street: string; city: string; state: string; zip: string };
export type ImportedContact = {
  primaryName: string;
  spouseName?: string;
  primaryEmail?: string;
  spouseEmail?: string;
  primaryPhone?: string;
  spousePhone?: string;
  mailingAddress?: Address;
  secondaryAddress?: Address;
  source?: string;
  tags?: string[];
  notes?: string;
};

export function mapContactRow(headers: string[], row: string[], mapping: Record<string, string>, batchTags = ""): ImportedContact {
  const fields: Record<string, string> = {};
  const notes: string[] = [];
  headers.forEach((header, index) => {
    const field = mapping[header];
    const value = row[index]?.trim();
    if (!value || !field || field === "__skip__") return;
    if (field === "notes") notes.push(/^(notes|comments)$/i.test(header.trim()) ? value : `${header.trim()}: ${value}`);
    else if (field === "tags") fields.tags = [fields.tags, value].filter(Boolean).join(",");
    else if (!fields[field]) fields[field] = value;
    else if (fields[field] !== value) notes.push(`${header.trim()}: ${value}`);
  });
  const contact: ImportedContact = { primaryName: [fields.primaryName, fields.lastName].filter(Boolean).join(" ") };
  const spouseName = [fields.spouseName, fields.spouseLastName].filter(Boolean).join(" ");
  if (spouseName) contact.spouseName = spouseName;
  for (const field of ["primaryEmail", "spouseEmail", "primaryPhone", "spousePhone", "source"] as const) {
    if (fields[field]) contact[field] = fields[field];
  }
  for (const [prefix, target] of [["mailing", "mailingAddress"], ["secondary", "secondaryAddress"]] as const) {
    const address = { street: fields[`${prefix}Street`] ?? "", city: fields[`${prefix}City`] ?? "", state: fields[`${prefix}State`] ?? "", zip: fields[`${prefix}Zip`] ?? "" };
    // Excel stores some postal codes as numbers; restore leading zeroes for US ZIPs.
    if (/^\d{1,4}$/.test(address.zip) && /^(?:[A-Z]{2})$/i.test(address.state)) address.zip = address.zip.padStart(5, "0");
    if (Object.values(address).some(Boolean)) contact[target] = address;
  }
  const tags = [...new Set([fields.tags, batchTags].filter(Boolean).join(",").split(",").map((tag) => tag.trim()).filter(Boolean))];
  if (tags.length) contact.tags = tags;
  if (notes.length) contact.notes = notes.join("\n");
  return contact;
}

export function prepareImportRows(data: string[][]) {
  const populated = data.filter((row) => row.some((cell) => cell.trim()));
  if (populated.length < 2) throw new Error("The file needs a header row and at least one contact.");
  const headers = populated[0].map((header) => header.trim());
  if (headers.some((header) => !header) || new Set(headers).size !== headers.length) {
    throw new Error("Column headers must be nonempty and unique.");
  }
  const rows = populated.slice(1);
  if (rows.length > 10_000) throw new Error("Import at most 10,000 contacts at a time.");
  if (rows.some((row) => row.length > headers.length && row.slice(headers.length).some((cell) => cell.trim()))) {
    throw new Error("Some rows contain more values than the header row. Check the file before importing.");
  }
  return { headers, rows };
}
