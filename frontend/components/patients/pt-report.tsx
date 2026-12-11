"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { FileText, Loader2, MessageCircle, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { editPatientRecord } from "@/lib/sync/sync-engine";
import {
  CLINIC_ADDRESS,
  CLINIC_NAME,
  CLINIC_PHONE,
  DOCTOR_CREDENTIALS,
  DOCTOR_NAME,
  DOCTOR_REG,
  GOOGLE_REVIEW_URL,
  REVIEW_REQUEST_TEXT,
  buildWhatsappUrl,
  cleanReportValues,
  cleanTreatments,
  formatReportDate,
  normalizeLineBreaks,
  reportAge,
  reportValuesFromPatient,
} from "@/lib/report/report";
import { shareReportOnWhatsapp } from "@/lib/report/share";
import type { Patient, PatientReportValues, TreatmentEntry } from "@/types/patient";
import { cn } from "@/lib/utils";
import { PtReportFields } from "./pt-report-fields";

/* ------------------------------------------------------------------ */
/* Printable A4 report sheet (black on white, theme-independent)       */
/* ------------------------------------------------------------------ */

function ReportSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-4">
      <h3 className="border-b-2 border-black pb-0.5 text-[14px] font-bold uppercase tracking-wide">
        {title}
      </h3>
      <div className="mt-1.5">{children}</div>
    </section>
  );
}

function TreatmentTable({ title, entries }: { title: string; entries: TreatmentEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <div className="mt-3 first:mt-0">
      <h4 className="text-[12px] font-bold uppercase tracking-wide">{title}</h4>
      <table className="mt-1 w-full border-collapse text-left text-[13px] leading-snug">
        <thead>
          <tr className="border-b border-neutral-500">
            <th className="w-[55%] py-1 pr-4 font-semibold">Treatments</th>
            <th className="py-1 font-semibold">Instructions</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry, i) => (
            <tr key={`${entry.treatment}-${i}`} className="border-b border-neutral-300">
              <td className="py-1 pr-4 align-top">{entry.treatment}</td>
              <td className="py-1 align-top">{entry.instructions}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DetailLine({ label, value }: { label: string; value?: string }) {
  if (!value?.trim()) return null;
  return (
    <p className="text-[13px] leading-snug">
      <span className="font-semibold">{label}: </span>
      {value}
    </p>
  );
}

/**
 * The report exactly as it prints / appears in the PDF.
 * Rendered in the preview tab and, hidden on screen, as the print root.
 */
export function PtReportSheet({ patient, className }: { patient: Patient; className?: string }) {
  const electro = cleanTreatments(patient.electrotherapy);
  const exercise = cleanTreatments(patient.exerciseTherapy);

  return (
    <div className={cn("bg-white p-6 text-black sm:p-8", className)}>
      {/* Header: logo left, clinic / doctor right */}
      <header className="flex items-start justify-between gap-4 border-b-2 border-black pb-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo-emblem.png"
          alt={`${CLINIC_NAME} logo`}
          className="h-14 w-14 shrink-0 object-contain sm:h-16 sm:w-16"
        />
        <div className="text-right">
          <p className="text-base font-bold leading-tight sm:text-lg">{CLINIC_NAME}</p>
          <p className="mt-0.5 text-[14px] font-semibold">{DOCTOR_NAME}</p>
          <p className="text-[12px] leading-snug">{DOCTOR_CREDENTIALS}</p>
          <p className="text-[12px] leading-snug">{DOCTOR_REG}</p>
          <p className="ml-auto mt-1 max-w-[340px] text-[12px] leading-snug">{CLINIC_ADDRESS}</p>
          <p className="text-[12px] leading-snug">{CLINIC_PHONE}</p>
        </div>
      </header>

      <h2 className="mt-4 text-[14px] font-bold uppercase tracking-wide">Patient Details</h2>
      <div className="mt-1.5 grid grid-cols-[1.4fr_1fr] gap-x-8">
        <div>
          <DetailLine label="Name" value={patient.patientName} />
          <DetailLine label="Phone" value={patient.phone} />
          <DetailLine label="Date Joined" value={formatReportDate(patient.createdAt)} />
        </div>
        <div>
          <DetailLine label="Age" value={reportAge(patient)} />
          <DetailLine label="Height" value={patient.height} />
          <DetailLine label="Weight" value={patient.weight} />
        </div>
      </div>

      {patient.problem?.trim() && (
        <ReportSection title="Problem">
          <p className="whitespace-pre-line text-[13px] leading-snug">
            {normalizeLineBreaks(patient.problem.trim())}
          </p>
        </ReportSection>
      )}

      {patient.observation?.trim() && (
        <ReportSection title="On Observation">
          <p className="whitespace-pre-line text-[13px] leading-snug">
            {normalizeLineBreaks(patient.observation.trim())}
          </p>
        </ReportSection>
      )}

      {(electro.length > 0 || exercise.length > 0) && (
        <ReportSection title="PT Management">
          <TreatmentTable title="Electrotherapy" entries={electro} />
          <TreatmentTable title="Exercise Therapy" entries={exercise} />
        </ReportSection>
      )}

      {patient.advice?.trim() && (
        <ReportSection title="Advice">
          <p className="whitespace-pre-line text-[13px] leading-snug">
            {normalizeLineBreaks(patient.advice.trim())}
          </p>
        </ReportSection>
      )}

      <div className="mt-10 text-right">
        <div className="ml-auto w-52 border-t border-black" aria-hidden />
        <p className="mt-1.5 text-[13px] font-bold uppercase">{DOCTOR_NAME}</p>
        <p className="text-[11px] leading-snug">
          {DOCTOR_CREDENTIALS} · {DOCTOR_REG}
        </p>
      </div>

      <footer className="mt-6 border-t border-neutral-300 pt-3 text-center">
        <div className="inline-flex flex-col items-center gap-1.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-full border border-neutral-300 bg-white text-[15px] font-bold text-[#4285F4]">
            G
          </span>
          <p className="text-[13px]">
            {REVIEW_REQUEST_TEXT} —{" "}
            <a
              href={GOOGLE_REVIEW_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-blue-700 underline"
            >
              Click here
            </a>
          </p>
          <span className="text-[15px] leading-none tracking-[2px] text-[#D4AF37]" aria-label="5 stars">
            ★★★★★
          </span>
        </div>
      </footer>
    </div>
  );
}

/**
 * Print-only copy of the sheet, guaranteed to fit exactly one A4 page.
 *
 * On screen it sits offscreen (but laid out at true A4 width) so it can
 * measure its own height; if the content is taller than one page it is
 * scaled down with a transform — shrunk, never truncated. Print CSS in
 * globals.css hides everything else with display:none (visibility:hidden
 * kept the app layout alive and produced blank extra pages) and pins this
 * root to a single 210mm x 296mm page with @page margin 0.
 */
export function PtReportPrintRoot({ patient }: { patient: Patient }) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const measure = () => {
      // offsetHeight is layout height, unaffected by the parent transform.
      const heightPx = el.offsetHeight;
      if (!heightPx) return;
      const pageHeightPx = 295 * (96 / 25.4); // usable A4 height, safety margin
      setScale(Math.min(1, pageHeightPx / heightPx));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [patient]);

  return (
    <div className="pt-report-print-root" aria-hidden>
      <div
        className="pt-report-print-scale"
        style={{ transform: `scale(${scale})`, transformOrigin: "top center" }}
      >
        <div ref={sheetRef}>
          <PtReportSheet patient={patient} className="p-8" />
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* WhatsApp action (shared by details sheet + report preview)          */
/* ------------------------------------------------------------------ */

export async function sendReportOnWhatsapp(patient: Patient): Promise<void> {
  try {
    const outcome = await shareReportOnWhatsapp(patient);
    if (outcome === "shared") {
      toast.success("Report shared — confirm the patient in WhatsApp to send");
    } else if (outcome === "fallback") {
      toast.success("PDF downloaded · WhatsApp opened — attach the PDF in the chat");
    } else if (outcome === "fallback-blocked") {
      toast.warning("PDF downloaded. Use “WhatsApp text only” to open the patient's chat.");
    }
    // "cancelled": doctor dismissed the share sheet — stay silent.
  } catch {
    toast.error("Could not generate the report PDF. Please try again.");
  }
}

/* ------------------------------------------------------------------ */
/* Editor                                                              */
/* ------------------------------------------------------------------ */

function PtReportBody({ patient, initialTab }: { patient: Patient; initialTab: "edit" | "preview" }) {
  const [tab, setTab] = useState<"edit" | "preview">(initialTab);
  const [values, setValues] = useState<PatientReportValues>(() =>
    reportValuesFromPatient(patient)
  );
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);

  const draft: PatientReportValues = useMemo(() => cleanReportValues(values), [values]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(reportValuesFromPatient(patient));

  async function handleSave() {
    setSaving(true);
    try {
      await editPatientRecord(patient.localId, draft);
      toast.success("PT report saved · will sync automatically");
      setTab("preview");
    } catch {
      toast.error("Could not save the report. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleWhatsapp() {
    setSending(true);
    try {
      await sendReportOnWhatsapp(patient);
    } finally {
      setSending(false);
    }
  }

  return (
    <Tabs value={tab} onValueChange={(v) => setTab(v as "edit" | "preview")}>
      <TabsList className="w-full sm:w-auto">
        <TabsTrigger value="edit" className="flex-1 sm:flex-none">
          Edit report
        </TabsTrigger>
        <TabsTrigger value="preview" className="flex-1 sm:flex-none">
          Preview &amp; send
        </TabsTrigger>
      </TabsList>

      <TabsContent value="edit" className="space-y-6">
        <PtReportFields values={values} onChange={setValues} idPrefix="report" />

        <Button type="button" size="lg" className="w-full sm:w-auto sm:min-w-44" disabled={saving} onClick={handleSave}>
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Saving…
            </>
          ) : (
            "Save report"
          )}
        </Button>
      </TabsContent>

      <TabsContent value="preview" className="space-y-4">
        {dirty && (
          <p className="rounded-md bg-[hsl(var(--amber-soft))] px-3 py-2 text-[13px] font-medium text-foreground">
            You have unsaved changes — save the report first so print and WhatsApp use the latest
            version.
          </p>
        )}
        <div className="overflow-hidden rounded-lg border border-border shadow-soft">
          <PtReportSheet patient={patient} />
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button type="button" onClick={() => window.print()}>
            <Printer className="h-4 w-4" aria-hidden />
            Print report
          </Button>
          <Button type="button" variant="secondary" disabled={sending} onClick={handleWhatsapp}>
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <MessageCircle className="h-4 w-4" aria-hidden />
            )}
            Send on WhatsApp
          </Button>
          <Button type="button" variant="outline" asChild>
            <a href={buildWhatsappUrl(patient)} target="_blank" rel="noopener noreferrer">
              <MessageCircle className="h-4 w-4" aria-hidden />
              WhatsApp text only
            </a>
          </Button>
        </div>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          “Send on WhatsApp” creates a PDF of this report and opens the share sheet — pick WhatsApp
          and the patient, then confirm sending inside WhatsApp. If sharing isn’t available, the PDF
          downloads and the patient’s WhatsApp chat opens with a short message — attach the PDF
          there. The message never includes the full report text or the long review link; the
          review link is inside the PDF.
        </p>
      </TabsContent>
    </Tabs>
  );
}

/** PT Report dialog: edit the plan, preview the A4 sheet, print / WhatsApp. */
export function PtReportDialog({
  patient,
  open,
  onOpenChange,
  initialTab = "edit",
}: {
  patient: Patient | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: "edit" | "preview";
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl">
            <FileText className="h-5 w-5" aria-hidden />
            PT Report{patient ? ` — ${patient.patientName}` : ""}
          </DialogTitle>
          <DialogDescription>
            Fill the PT management plan, then print it or send it to the patient on WhatsApp.
            Changes save on this device instantly and sync automatically.
          </DialogDescription>
        </DialogHeader>
        {patient && open && (
          <PtReportBody key={`${patient.localId}-${initialTab}`} patient={patient} initialTab={initialTab} />
        )}
      </DialogContent>
    </Dialog>
  );
}
