"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useConvexAuth, useConvex } from "convex/react";
import { api as _api } from "../../../../../../convex/_generated/api";
import { Button } from "@/components/ui/button";
import {
  Cake,
  AlertCircle,
  TrendingUp,
  PartyPopper,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ContactImportPreview } from "@/components/dashboard/contact-import-preview";
import { verifyContactImportBackend, contactImportFailureMessage } from "@/lib/contact-import-readiness";
import { Input } from "@/components/ui/input";
import { CONTACT_FIELDS, autoMapHeaders, mapContactRow, prepareImportRows } from "@/lib/contact-import";
import { Label } from "@/components/ui/label"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = _api as any;

type Step = "upload" | "map" | "preview" | "importing" | "summary";

const BATCH_SIZE = 25;
const PREVIEW_PAGE_SIZE = 10;
const DUPLICATE_LABELS = { skip: "Skip duplicates", merge: "Merge (fill empty fields only)", overwrite: "Overwrite existing" };

export default function ImportContactsPage() {
  const router = useRouter();
  const convex = useConvex();
  const [fileName, setFileName] = useState("");
  const [previewPage, setPreviewPage] = useState(0);
  const [importError, setImportError] = useState("");
  const [checkingBackend, setCheckingBackend] = useState(false);
  const [fileError, setFileError] = useState("");
  const [batchTags, setBatchTags] = useState("");
  const [step, setStep] = useState<Step>("upload");
  const goToStep = useCallback((next: Step) => {
    setStep(next);
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRows, setCsvRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [duplicateAction, setDuplicateAction] = useState<
    "skip" | "merge" | "overwrite"
  >("skip");
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [summary, setSummary] = useState({
    created: 0,
    skipped: 0,
    merged: 0,
    errors: [] as string[],
  });

  const importBatch = useMutation(api.contactImport.importBatch);
  const updateOnboarding = useMutation(api.organizations.updateOnboardingProgress);
  // Load insights after import is complete
  const { isAuthenticated } = useConvexAuth();
  const insights = useQuery(
    api.contacts.getImportInsights,
    isAuthenticated && step === "summary" ? {} : "skip"
  );

  const handleFileUpload = useCallback(async (file: File) => {
    setFileError("");
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error("Choose a file smaller than 5 MB.");
      let data: string[][];
      if (/\.xlsx$/i.test(file.name)) {
        const { readSheet } = await import("read-excel-file/browser");
        const rows = await readSheet(file);
        data = rows.map((row) => row.map((cell) => cell === null || cell === undefined ? "" : String(cell)));
      } else if (/\.csv$/i.test(file.name)) {
        const [{ default: Papa }, csv] = await Promise.all([import("papaparse"), file.text()]);
        const result = Papa.parse<string[]>(csv, { skipEmptyLines: "greedy" });
        if (result.errors.some(error => error.code !== "UndetectableDelimiter")) throw new Error("The CSV could not be read. Check its formatting.");
        data = result.data;
      } else {
        throw new Error("Choose a CSV or Excel (.xlsx) file.");
      }
      const { headers, rows } = prepareImportRows(data);
      setFileName(file.name);
      setPreviewPage(0);
      setImportError("");
      setCsvHeaders(headers);
      setCsvRows(rows);
      setMapping(autoMapHeaders(headers));
      goToStep("map");
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "The file could not be read.");
    }
  }, [goToStep]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) void handleFileUpload(file);
  }, [handleFileUpload]);

  const mapRow = (row: string[]) => mapContactRow(csvHeaders, row, mapping, batchTags);

  const [safeRetry, setSafeRetry] = useState(false);
  const previewStart = previewPage * PREVIEW_PAGE_SIZE;
  const previewRows = csvRows.slice(previewStart, previewStart + PREVIEW_PAGE_SIZE).map(mapRow);

  const handleImport = async () => {
    setImportError("");
    setCheckingBackend(true);
    try {
      await verifyContactImportBackend(() => convex.query(api.release.status, {}));
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "Could not check contact import. Please try again.");
      return;
    } finally {
      setCheckingBackend(false);
    }
    const canRetry = csvRows.every(row => {
      const c = mapRow(row);
      return c.primaryEmail || c.primaryPhone?.replace(/\D/g, "") || (c.mailingAddress?.street && c.mailingAddress.zip);
    });
    setSafeRetry(canRetry);
    goToStep("importing");
    const total = csvRows.length;
    setProgress({ current: 0, total });

    let totalCreated = 0;
    let totalSkipped = 0;
    let totalMerged = 0;
    const allErrors: string[] = [];

    try {
    for (let i = 0; i < csvRows.length; i += BATCH_SIZE) {
      const batch = csvRows.slice(i, i + BATCH_SIZE);
      const mapped = batch.map(mapRow);

      if (mapped.length > 0) {
        const result = await importBatch({
          contacts: mapped,
          duplicateAction,
        });
        totalCreated += result.created;
        totalSkipped += result.skipped;
        totalMerged += result.merged;
        allErrors.push(...result.errors);
      }

      setProgress({ current: Math.min(i + BATCH_SIZE, total), total });
    }

    } catch {
      allErrors.push(canRetry ? contactImportFailureMessage(totalCreated + totalMerged) : "Some rows have no duplicate matching information. Check saved contacts and remove confirmed rows from your file before importing again.");
    }

    setSummary({
      created: totalCreated,
      skipped: totalSkipped,
      merged: totalMerged,
      errors: allErrors,
    });
    goToStep("summary");

    // Mark onboarding step complete
    if (totalCreated > 0) {
      try {
        await updateOnboarding({ step: "contactsImported" });
      } catch { /* non-critical */ }
    }
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl text-on-surface">
      <h1 className="text-2xl font-semibold sm:text-3xl">Import Contacts</h1>
      <p className="mt-2 text-sm leading-6 text-on-surface-variant">Bring your contacts, households, and mailing addresses into your CRM.</p>
      <ol aria-label="Import progress" className="mt-6 flex flex-wrap gap-x-6 gap-y-2 border-b border-outline-variant pb-4 text-sm">
        {([['upload', 'Choose file'], ['map', 'Match fields'], ['preview', 'Review & import']] as const).map(([value, label]) => <li key={value} aria-current={step === value || (value === 'preview' && (step === 'importing' || step === 'summary')) ? 'step' : undefined} className="text-on-surface-variant aria-[current=step]:font-semibold aria-[current=step]:text-primary">{label}</li>)}
      </ol>

      {fileError && <p role="alert" className="mt-4 text-error">{fileError}</p>}

      {/* Step 1: Upload */}
      {step === "upload" && (
        <div
          onDrop={handleDrop}
          onDragOver={(e) => e.preventDefault()}
          className="mt-6 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-outline-variant px-5 py-12 text-center"
        >
          <p className="text-lg font-medium">
            Drop a CSV or Excel file here or click to upload
          </p>
          <p className="mt-1 text-sm text-on-surface-variant">
            Use a header row on the first worksheet. Maximum 5 MB and 10,000 contacts.
          </p>
          <input
            type="file"
            aria-label="Choose contact file"
            accept=".csv,.xlsx"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileUpload(file);
            }}
            className="mt-4"
          />
        </div>
      )}

      {/* Step 2: Map Fields */}
      {step === "map" && (
        <div className="mt-6 space-y-4">
          <p className="text-sm text-on-surface-variant">
            {csvRows.length} rows found. Map file columns to contact fields:
          </p>
          <div className="divide-y divide-outline-variant rounded-xl border border-outline-variant bg-surface-container-lowest px-4 [&>div]:py-3">
            {csvHeaders.map((header) => (
              <div key={header} className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center sm:gap-6">
                <span className="break-words text-sm font-medium">
                  {header}
                </span>
                <Select
                  value={mapping[header] ?? "__skip__"}
                  onValueChange={(v) =>
                    v !== null && setMapping((previous) => ({ ...previous, [header]: v }))
                  }
                >
                  <SelectTrigger className="w-full min-w-0" aria-label={`Contact field for ${header}`}>
                    <SelectValue>{CONTACT_FIELDS.find((field) => field.value === mapping[header])?.label ?? "Skip this column"}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {CONTACT_FIELDS.map((f) => (
                      <SelectItem key={f.value} value={f.value}>
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>

          <div>
            <Label htmlFor="import-tags">Tags for all imported contacts</Label>
            <Input id="import-tags" value={batchTags} onChange={(e) => setBatchTags(e.target.value)} placeholder="e.g. SOI (comma-separated)" />
          </div>
          <p className="text-sm text-on-surface-variant">Additional email, phone, and family columns map to labeled notes. Review mappings before importing.</p>
          <div>
            <Label>Duplicate Handling</Label>
            <Select
              value={duplicateAction}
              onValueChange={(v) => v !== null && setDuplicateAction(v as typeof duplicateAction)}
            >
              <SelectTrigger className="mt-1 w-full">
                <SelectValue>{DUPLICATE_LABELS[duplicateAction]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="skip">Skip duplicates</SelectItem>
                <SelectItem value="merge">Merge (fill empty fields only)</SelectItem>
                <SelectItem value="overwrite">Overwrite existing</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex gap-2">
            <Button
              onClick={() => goToStep("preview")}
              disabled={!Object.values(mapping).some((field) => field === "primaryName" || field === "lastName")}
            >
              Preview
            </Button>
            <Button variant="ghost" onClick={() => goToStep("upload")}>
              Back
            </Button>
          </div>
        </div>
      )}

      {/* Step 3: Preview */}
      {step === "preview" && (
        <div className="mt-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold">Review your contacts</h2>
              <p className="mt-1 break-words text-sm text-on-surface-variant">{fileName} · {csvRows.length} contacts · {DUPLICATE_LABELS[duplicateAction]}</p>
            </div>
            <Button variant="outline" onClick={() => { setImportError(""); goToStep("map"); }} disabled={checkingBackend}>Edit field mapping</Button>
          </div>
          <p className="text-sm text-on-surface-variant">Review the household members and both addresses. Expand a contact’s notes to check additional details.</p>
          {importError && <div role="alert" className="rounded-xl border border-error/30 bg-error-container/30 p-4 text-sm leading-6 text-error">{importError}</div>}
          <ContactImportPreview contacts={previewRows} startIndex={previewStart} />
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <p className="tabular-nums text-on-surface-variant">Showing {previewStart + 1}–{Math.min(previewStart + PREVIEW_PAGE_SIZE, csvRows.length)} of {csvRows.length} contacts</p>
            <div className="flex gap-2">
              <Button variant="outline" disabled={previewPage === 0 || checkingBackend} onClick={() => { setPreviewPage((page) => page - 1); window.scrollTo({ top: 0, behavior: "instant" }); }}>Previous</Button>
              <Button variant="outline" disabled={previewStart + PREVIEW_PAGE_SIZE >= csvRows.length || checkingBackend} onClick={() => { setPreviewPage((page) => page + 1); window.scrollTo({ top: 0, behavior: "instant" }); }}>Next</Button>
            </div>
          </div>
          <div className="flex flex-col items-start gap-3 border-t border-outline-variant pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-on-surface-variant">All {csvRows.length} contacts will be processed. No emails will be sent.</p>
            <Button onClick={handleImport} disabled={checkingBackend}>{checkingBackend ? "Checking workspace…" : `Import ${csvRows.length} Contacts`}</Button>
          </div>
        </div>
      )}

      {/* Step 4: Importing */}
      {step === "importing" && (
        <div className="mt-6 space-y-4">
          <p className="text-lg font-medium">Importing...</p>
          <div className="h-3 w-full rounded-md bg-surface-container-high">
            <div
              className="h-3 rounded-md bg-primary transition-all"
              style={{
                width: `${progress.total ? (progress.current / progress.total) * 100 : 0}%`,
              }}
            />
          </div>
          <p className="text-sm text-on-surface-variant">
            {progress.current} of {progress.total} rows processed
          </p>
        </div>
      )}

      {/* Step 5: Summary + Celebration */}
      {step === "summary" && (
        <div className="mt-6 space-y-6">
          {/* Celebration Header */}
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary">
              {summary.errors.length ? <AlertCircle className="h-6 w-6 text-on-primary" strokeWidth={1.5} /> : <PartyPopper className="h-6 w-6 text-on-primary" strokeWidth={1.5} />}
            </div>
            <div>
              <h2 className="font-sans text-2xl font-semibold text-on-surface">
                {summary.errors.length ? "Import finished with issues" : "Import Complete!"}
              </h2>
              <p className="text-sm text-on-surface-variant">
                {summary.errors.length ? "Review the issue below before retrying." : "Your contacts are ready to review in your CRM."}
              </p>
            </div>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-xl bg-success/10 p-4 text-center">
              <p className="font-sans tabular-nums text-3xl font-semibold text-success">
                {summary.created}
              </p>
              <p className="text-sm text-on-surface-variant">Created</p>
            </div>
            <div className="rounded-xl bg-warning/10 p-4 text-center">
              <p className="font-sans tabular-nums text-3xl font-semibold text-warning">
                {summary.skipped}
              </p>
              <p className="text-sm text-on-surface-variant">Skipped</p>
            </div>
            <div className="rounded-xl bg-info/10 p-4 text-center">
              <p className="font-sans tabular-nums text-3xl font-semibold text-info">
                {summary.merged}
              </p>
              <p className="text-sm text-on-surface-variant">Merged</p>
            </div>
          </div>

          {/* Insights Card */}
          {insights && (
            <div className="rounded-xl border border-outline-variant bg-surface-container-lowest p-6 shadow-none space-y-4">
              <h3 className="font-sans text-lg font-semibold text-on-surface">
                Quick Insights
              </h3>
              <div className="space-y-3">
                {insights.birthdaysThisWeek > 0 && (
                  <div className="flex items-center gap-3 text-sm">
                    <Cake className="h-5 w-5 text-tertiary" strokeWidth={1.5} />
                    <span>
                      <strong>{insights.birthdaysThisWeek}</strong> contact
                      {insights.birthdaysThisWeek !== 1 ? "s have" : " has"} a
                      birthday this week
                    </span>
                  </div>
                )}
                {insights.notContactedIn90Days > 0 && (
                  <div className="flex items-center gap-3 text-sm">
                    <AlertCircle className="h-5 w-5 text-warning" strokeWidth={1.5} />
                    <span>
                      <strong>{insights.notContactedIn90Days}</strong> contact
                      {insights.notContactedIn90Days !== 1 ? "s haven't" : " hasn't"}{" "}
                      been reached in 90+ days
                    </span>
                  </div>
                )}
                {insights.topScoredContact && (
                  <div className="flex items-center gap-3 text-sm">
                    <TrendingUp className="h-5 w-5 text-primary" strokeWidth={1.5} />
                    <span>
                      <strong>{insights.topScoredContact.name}</strong> has the
                      highest behavioral score ({insights.topScoredContact.score})
                    </span>
                  </div>
                )}
                {!insights.birthdaysThisWeek &&
                  !insights.notContactedIn90Days &&
                  !insights.topScoredContact && (
                    <p className="text-sm text-on-surface-variant">
                      Insights will appear here as your contacts engage with your
                      portal and communications.
                    </p>
                  )}
              </div>
            </div>
          )}

          {/* Errors */}
          {summary.errors.length > 0 && (
            <div className="rounded-xl border border-error/20 bg-error-container/30 p-4">
              <p className="font-medium text-error">
                {summary.errors.length} error
                {summary.errors.length !== 1 ? "s" : ""}:
              </p>
              <ul className="mt-2 list-disc pl-5 text-sm text-error/80">
                {summary.errors.slice(0, 20).map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
                {summary.errors.length > 20 && (
                  <li>...and {summary.errors.length - 20} more</li>
                )}
              </ul>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap gap-3">
            {safeRetry && summary.errors.length > 0 && <Button variant="outline" onClick={() => { setDuplicateAction("skip"); setImportError(""); goToStep("preview"); }}>Review & retry with Skip duplicates</Button>}
            <Button
              onClick={() => router.push("/dashboard/contacts")}
              className="rounded-md bg-primary px-6 py-3 text-on-primary shadow-sm"
            >
              View Contacts
            </Button>
            <Button
              variant="outline"
              className="rounded-md px-6 py-3"
              onClick={() => {
                goToStep("upload");
                setBatchTags("");
                setDuplicateAction("skip");
                setSafeRetry(false);
                setFileError("");
                setImportError("");
                setCsvHeaders([]);
                setCsvRows([]);
                setMapping({});
              }}
            >
              Import Another
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
