"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { FileText, Loader2, MessageCircle, Plus, Printer, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
  CLINIC_NAME,
  DOCTOR_NAME,
  ELECTROTHERAPY_TREATMENTS,
  EXERCISE_THERAPY_TREATMENTS,
  buildWhatsappUrl,
  cleanTreatments,
  formatReportDate,
  reportAge,
} from "@/lib/report/report";
import { shareReportOnWhatsapp } from "@/lib/report/share";
import type { Patient, PatientReportValues, TreatmentEntry } from "@/types/patient";
import { cn } from "@/lib/utils";
import { SuggestionChip, SuggestionChips } from "./suggestion-chips";

/* Suggestion chips: common wording, tap instead of typing. */
const OBSERVATION_SUGGESTIONS = [
  "Tenderness present", "Swelling present", "No swelling", "ROM restricted",
  "Muscle weakness", "Muscle spasm", "Stiffness present", "Gait abnormal",
  "Posture abnormal", "Numbness / tingling",
] as const;
const PAIN_SCORE_SUGGESTIONS = ["Pain 3/10", "Pain 5/10", "Pain 7/10"] as const;
const ADVICE_SUGGESTIONS = [
  "Icing after therapy", "Hot pack", "Rest", "Avoid heavy lifting",
  "Avoid prolonged sitting", "Home exercises daily", "Posture correction",
  "Drink plenty of water", "Wear knee support / belt", "Come for next session",
] as const;
const ELECTRO_INSTRUCTION_SUGGESTIONS = ["5 min", "8 min", "10 min", "15 min", "20 min"] as const;
const EXERCISE_REP_SUGGESTIONS = ["3 sets × 10 reps", "3 sets × 15 reps", "Hold 5 sec"] as const;
const EXERCISE_EXTRA_SUGGESTIONS = ["Twice daily", "Pain-free range"] as const;
const CUSTOM_EXERCISE_SUGGESTIONS = [
  "SLR", "Static Quads", "Dynamic Quads", "Heel Slides", "Quadriceps Sets",
  "CPM", "Gait Training", "Cycling", "Hamstring Stretch", "Calf Stretch",
] as const;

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
          <p className="whitespace-pre-line text-[13px] leading-snug">{patient.problem.trim()}</p>
        </ReportSection>
      )}

      {patient.observation?.trim() && (
        <ReportSection title="On Observation">
          <p className="whitespace-pre-line text-[13px] leading-snug">
            {patient.observation.trim()}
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
          <p className="whitespace-pre-line text-[13px] leading-snug">{patient.advice.trim()}</p>
        </ReportSection>
      )}

      <div className="mt-10 text-right">
        <div className="ml-auto w-52 border-t border-black" aria-hidden />
        <p className="mt-1.5 text-[13px] font-bold uppercase">{DOCTOR_NAME}</p>
      </div>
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

type Selection = Record<string, string>; // treatment -> instructions (present = ticked)

function toSelection(entries: TreatmentEntry[] | undefined, presets: readonly string[]): Selection {
  const selection: Selection = {};
  for (const entry of cleanTreatments(entries)) {
    if (presets.includes(entry.treatment)) selection[entry.treatment] = entry.instructions;
  }
  return selection;
}

function fromSelection(selection: Selection, presets: readonly string[]): TreatmentEntry[] {
  return presets
    .filter((treatment) => treatment in selection)
    .map((treatment) => ({ treatment, instructions: selection[treatment].trim() }));
}

/** Duration / reps chips under a treatment instructions input. */
function InstructionChips({
  kind,
  value,
  onChange,
}: {
  kind: "electro" | "exercise";
  value: string;
  onChange: (next: string) => void;
}) {
  if (kind === "electro") {
    return (
      <SuggestionChips
        suggestions={ELECTRO_INSTRUCTION_SUGGESTIONS}
        value={value}
        onChange={onChange}
        exclusive
        ariaLabel="Duration suggestions"
        className="mt-2"
      />
    );
  }
  return (
    <div className="mt-2 space-y-1.5">
      <SuggestionChips
        suggestions={EXERCISE_REP_SUGGESTIONS}
        value={value}
        onChange={onChange}
        exclusive
        ariaLabel="Sets and reps suggestions"
      />
      <SuggestionChips
        suggestions={EXERCISE_EXTRA_SUGGESTIONS}
        value={value}
        onChange={onChange}
        ariaLabel="Exercise instruction suggestions"
      />
    </div>
  );
}

function TreatmentChecklist({
  title,
  presets,
  selection,
  onChange,
  idPrefix,
  instructionKind,
}: {
  title: string;
  presets: readonly string[];
  selection: Selection;
  onChange: (next: Selection) => void;
  idPrefix: string;
  instructionKind: "electro" | "exercise";
}) {
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </legend>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {presets.map((treatment) => {
          const checked = treatment in selection;
          const id = `${idPrefix}-${treatment.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
          return (
            <div
              key={treatment}
              className={cn(
                "rounded-lg border p-3 transition-colors",
                checked ? "border-primary/60 bg-accent/40" : "border-border bg-card"
              )}
            >
              <label htmlFor={id} className="flex min-h-[44px] cursor-pointer items-center gap-3">
                <input
                  id={id}
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => {
                    const next = { ...selection };
                    if (e.target.checked) next[treatment] = "";
                    else delete next[treatment];
                    onChange(next);
                  }}
                  className="h-5 w-5 shrink-0 accent-[hsl(var(--primary))]"
                />
                <span className="text-[15px] font-medium text-foreground">{treatment}</span>
              </label>
              {checked && (
                <>
                  <Input
                    aria-label={`Instructions for ${treatment}`}
                    placeholder={instructionKind === "electro" ? "Instructions, e.g. 8 min" : "Instructions, e.g. 3 sets × 10 reps"}
                    value={selection[treatment]}
                    onChange={(e) => onChange({ ...selection, [treatment]: e.target.value })}
                    className="mt-1"
                  />
                  <InstructionChips
                    kind={instructionKind}
                    value={selection[treatment]}
                    onChange={(next) => onChange({ ...selection, [treatment]: next })}
                  />
                </>
              )}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

function initialValues(patient: Patient): PatientReportValues {
  return {
    height: patient.height ?? "",
    weight: patient.weight ?? "",
    observation: patient.observation ?? "",
    advice: patient.advice ?? "",
    electrotherapy: cleanTreatments(patient.electrotherapy),
    exerciseTherapy: cleanTreatments(patient.exerciseTherapy),
  };
}

function PtReportBody({ patient, initialTab }: { patient: Patient; initialTab: "edit" | "preview" }) {
  const [tab, setTab] = useState<"edit" | "preview">(initialTab);
  const [height, setHeight] = useState(patient.height ?? "");
  const [weight, setWeight] = useState(patient.weight ?? "");
  const [observation, setObservation] = useState(patient.observation ?? "");
  const [advice, setAdvice] = useState(patient.advice ?? "");
  const [electro, setElectro] = useState<Selection>(() =>
    toSelection(patient.electrotherapy, ELECTROTHERAPY_TREATMENTS)
  );
  const [exercise, setExercise] = useState<Selection>(() =>
    toSelection(patient.exerciseTherapy, EXERCISE_THERAPY_TREATMENTS)
  );
  const [custom, setCustom] = useState<TreatmentEntry[]>(() =>
    cleanTreatments(patient.exerciseTherapy).filter(
      (e) => !(EXERCISE_THERAPY_TREATMENTS as readonly string[]).includes(e.treatment)
    )
  );
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);

  const draft: PatientReportValues = useMemo(
    () => ({
      height: height.trim(),
      weight: weight.trim(),
      observation: observation.trim(),
      advice: advice.trim(),
      electrotherapy: fromSelection(electro, ELECTROTHERAPY_TREATMENTS),
      exerciseTherapy: [
        ...fromSelection(exercise, EXERCISE_THERAPY_TREATMENTS),
        ...cleanTreatments(custom),
      ],
    }),
    [height, weight, observation, advice, electro, exercise, custom]
  );
  const dirty = JSON.stringify(draft) !== JSON.stringify(initialValues(patient));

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
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="report-height">Height</Label>
            <Input
              id="report-height"
              placeholder="e.g. 5.2 ft"
              value={height}
              onChange={(e) => setHeight(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="report-weight">Weight</Label>
            <Input
              id="report-weight"
              placeholder="e.g. 65 kg"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
            />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="report-observation">On Observation</Label>
            <Textarea
              id="report-observation"
              placeholder={"e.g. ROM both knee flexion 95 degree\nPain score 5/10"}
              value={observation}
              onChange={(e) => setObservation(e.target.value)}
              rows={4}
            />
            <SuggestionChips
              suggestions={PAIN_SCORE_SUGGESTIONS}
              value={observation}
              onChange={setObservation}
              separator="\n"
              exclusive
              ariaLabel="Pain score suggestions"
            />
            <SuggestionChips
              suggestions={OBSERVATION_SUGGESTIONS}
              value={observation}
              onChange={setObservation}
              separator="\n"
              ariaLabel="Observation suggestions"
            />
          </div>
        </div>

        <TreatmentChecklist
          title="Electrotherapy"
          presets={ELECTROTHERAPY_TREATMENTS}
          selection={electro}
          onChange={setElectro}
          idPrefix="electro"
          instructionKind="electro"
        />

        <TreatmentChecklist
          title="Exercise Therapy"
          presets={EXERCISE_THERAPY_TREATMENTS}
          selection={exercise}
          onChange={setExercise}
          idPrefix="exercise"
          instructionKind="exercise"
        />

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Custom exercises
          </legend>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Common exercise suggestions">
            {CUSTOM_EXERCISE_SUGGESTIONS.map((name) => {
              const added = custom.some(
                (c) => c.treatment.trim().toLowerCase() === name.toLowerCase()
              );
              return (
                <SuggestionChip
                  key={name}
                  label={name}
                  selected={added}
                  onClick={() =>
                    setCustom(
                      added
                        ? custom.filter(
                            (c) => c.treatment.trim().toLowerCase() !== name.toLowerCase()
                          )
                        : [...custom, { treatment: name, instructions: "" }]
                    )
                  }
                />
              );
            })}
          </div>
          {custom.map((entry, i) => (
            <div key={i} className="rounded-lg border border-border bg-card p-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Input
                aria-label={`Custom exercise ${i + 1}`}
                placeholder="Exercise, e.g. SLR"
                value={entry.treatment}
                onChange={(e) =>
                  setCustom(custom.map((c, j) => (j === i ? { ...c, treatment: e.target.value } : c)))
                }
                className="sm:flex-1"
              />
              <Input
                aria-label={`Instructions for custom exercise ${i + 1}`}
                placeholder="Instructions"
                value={entry.instructions}
                onChange={(e) =>
                  setCustom(
                    custom.map((c, j) => (j === i ? { ...c, instructions: e.target.value } : c))
                  )
                }
                className="sm:flex-1"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={`Remove custom exercise ${i + 1}`}
                className="shrink-0 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => setCustom(custom.filter((_, j) => j !== i))}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
              </Button>
            </div>
            <InstructionChips
              kind="exercise"
              value={entry.instructions}
              onChange={(next) =>
                setCustom(custom.map((c, j) => (j === i ? { ...c, instructions: next } : c)))
              }
            />
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            onClick={() => setCustom([...custom, { treatment: "", instructions: "" }])}
          >
            <Plus className="h-4 w-4" aria-hidden />
            Add custom exercise
          </Button>
        </fieldset>

        <div className="space-y-2">
          <Label htmlFor="report-advice">Advice</Label>
          <Textarea
            id="report-advice"
            placeholder="e.g. Icing after therapy"
            value={advice}
            onChange={(e) => setAdvice(e.target.value)}
            rows={3}
          />
          <SuggestionChips
            suggestions={ADVICE_SUGGESTIONS}
            value={advice}
            onChange={setAdvice}
            separator="\n"
            ariaLabel="Advice suggestions"
          />
        </div>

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
          downloads and the patient’s WhatsApp chat opens with a text summary to attach it to.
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
