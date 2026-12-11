"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ChevronDown, FileText, Loader2, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createPatient } from "@/lib/db/patient-repository";
import { editPatientRecord, triggerSync } from "@/lib/sync/sync-engine";
import { resolveAge } from "@/lib/patients/age";
import {
  blankReportValues,
  buildWhatsappUrl,
  cleanReportValues,
  reportValuesFromPatient,
  whatsappPhoneError,
} from "@/lib/report/report";
import { openWhatsappChatWindow, sendReportToWhatsappChat } from "@/lib/report/share";
import type { Patient, PatientFormValues } from "@/types/patient";
import { cn } from "@/lib/utils";
import { SuggestionChips } from "./suggestion-chips";
import { PtReportFields } from "./pt-report-fields";

/** Common physiotherapy cases — tap a chip instead of typing the complaint. */
const PROBLEM_SUGGESTIONS = [
  "Low back pain", "Neck pain", "Knee pain", "Shoulder pain", "Frozen shoulder",
  "Sciatica", "Cervical spondylosis", "Lumbar spondylosis",
  "Post-op knee replacement", "Post-op hip replacement", "Sports injury",
  "Heel pain / Plantar fasciitis", "Tennis elbow", "Wrist pain", "Ankle sprain",
  "Stroke rehabilitation", "Bell's palsy", "Post-fracture stiffness",
] as const;

interface FieldErrors {
  patientName?: string;
  age?: string;
  phone?: string;
  gender?: string;
  problem?: string;
  remainingPayment?: string;
}

const GENDERS = ["Male", "Female", "Other"] as const;

function validate(values: PatientFormValues): FieldErrors {
  const errors: FieldErrors = {};
  if (!values.patientName.trim()) errors.patientName = "Please enter the patient's name.";
  else if (values.patientName.trim().length < 2) errors.patientName = "Name looks too short.";

  if (!Number.isInteger(values.age) || values.age < 0) errors.age = "Please enter the age in years.";
  else if (values.age > 150) errors.age = "That age looks too high.";

  const digits = values.phone.replace(/\D/g, "");
  if (!values.phone.trim()) errors.phone = "Please enter a phone number.";
  else if (digits.length < 10) errors.phone = "Please enter at least 10 digits.";

  if (!values.gender) errors.gender = "Please select a gender.";

  if (!Number.isFinite(values.remainingPayment) || values.remainingPayment < 0) {
    errors.remainingPayment = "Enter 0 or more.";
  }

  if (!values.problem.trim()) errors.problem = "Please describe the problem or chief complaint.";
  return errors;
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-1.5 text-[13px] font-medium text-destructive animate-fade-in">
      {message}
    </p>
  );
}

function blankValues(): PatientFormValues {
  return {
    patientName: "",
    age: NaN,
    phone: "",
    gender: "",
    problem: "",
    injuryHistory: "",
    notes: "",
    remainingPayment: 0,
    ...blankReportValues(),
  };
}

/**
 * Premium patient form. On submit: UUID → IndexedDB (PENDING) → instant UI
 * update → toast → background sync. Never waits for the network.
 *
 * Pass `patient` to edit an existing record: the form prefills, and saving
 * updates the local record and re-queues it for sync (server + sheet).
 */
export function PatientForm({ patient, onSaved }: { patient?: Patient; onSaved?: () => void }) {
  const isEditing = Boolean(patient);
  const [values, setValues] = useState<PatientFormValues>(() => {
    if (!patient) return blankValues();
    return {
      patientName: patient.patientName,
      age: resolveAge(patient) ?? NaN,
      phone: patient.phone,
      gender: patient.gender,
      problem: patient.problem,
      injuryHistory: patient.injuryHistory ?? "",
      notes: patient.notes ?? "",
      remainingPayment: patient.remainingPayment ?? 0,
      ...reportValuesFromPatient(patient),
    };
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState<false | "save" | "whatsapp">(false);
  const [reportOpen, setReportOpen] = useState(true);

  const set = (key: "patientName" | "phone" | "problem" | "injuryHistory" | "notes") => (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    setValues((v) => ({ ...v, [key]: e.target.value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const inputClass = (hasError?: string) => cn(hasError && "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/30");

  /** Trim text fields + drop blank treatment rows before saving/sending. */
  function cleanValues(): PatientFormValues {
    return {
      ...values,
      patientName: values.patientName.trim(),
      phone: values.phone.trim(),
      problem: values.problem.trim(),
      injuryHistory: values.injuryHistory.trim(),
      notes: values.notes.trim(),
      ...cleanReportValues(values),
    };
  }

  /** Save patient + PT report in one go (IndexedDB first, syncs after). */
  async function savePatient(clean: PatientFormValues): Promise<Patient> {
    if (patient) {
      await editPatientRecord(patient.localId, clean);
      return { ...patient, ...clean, updatedAt: new Date().toISOString() };
    }
    const created = await createPatient(clean);
    if (typeof navigator === "undefined" || navigator.onLine) triggerSync();
    return created;
  }

  function validateOrToast(): PatientFormValues | null {
    const validation = validate(values);
    setErrors(validation);
    if (Object.keys(validation).length > 0) {
      toast.error("Please fix the highlighted fields.");
      return null;
    }
    return cleanValues();
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const clean = validateOrToast();
    if (!clean) return;

    setSaving("save");
    try {
      await savePatient(clean);
      const wasOffline = typeof navigator !== "undefined" && !navigator.onLine;
      toast.success(
        isEditing
          ? "Changes saved · will sync automatically"
          : wasOffline
            ? "Saved locally · Will sync when internet returns"
            : "Patient saved safely on this device"
      );
      onSaved?.();
    } catch {
      toast.error(isEditing ? "Could not save changes. Please try again." : "Could not save the patient. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  /**
   * Free Save & Send: save first, then open WhatsApp directly in the
   * registered number's chat with the report prefilled and the one-page
   * PDF downloaded to attach. The doctor taps Send inside WhatsApp —
   * wa.me cannot auto-send or attach the PDF itself.
   */
  async function handleSaveAndSend() {
    const clean = validateOrToast();
    if (!clean) return;

    const phoneError = whatsappPhoneError(clean.phone);
    if (phoneError) {
      setErrors((prev) => ({ ...prev, phone: phoneError }));
      toast.error("Fix the WhatsApp number, or use Save Patient instead.");
      return;
    }

    const offline = typeof navigator !== "undefined" && !navigator.onLine;
    // Open the chat window synchronously in this click, before any async
    // save/PDF work, so popup blockers don't eat it. Navigated after save.
    const chatWindow = offline ? null : openWhatsappChatWindow();

    setSaving("whatsapp");
    try {
      const saved = await savePatient(clean);
      if (offline) {
        toast.info(
          "Patient + report saved on this device · You're offline — send the report from patient details when internet returns"
        );
        onSaved?.();
        return;
      }
      const outcome = await sendReportToWhatsappChat(saved, chatWindow);
      if (outcome === "shared") {
        toast.success("Saved · Report shared — confirm the patient in WhatsApp to send");
      } else if (outcome === "cancelled") {
        toast.info("Saved · Share cancelled — nothing was sent");
      } else if (outcome === "opened") {
        toast.success("Saved · WhatsApp opened in the patient's chat — tap Send there, attach the downloaded PDF");
      } else if (outcome === "opened-no-pdf") {
        toast.warning("Saved · WhatsApp opened, but the PDF could not be generated");
      } else {
        toast.warning("Saved · Browser blocked the WhatsApp window", {
          duration: 12000,
          action: {
            label: "Open WhatsApp",
            onClick: () => window.open(buildWhatsappUrl(saved), "_blank", "noopener,noreferrer"),
          },
        });
      }
      onSaved?.();
    } catch {
      chatWindow?.close();
      toast.error("Could not save the patient. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const reportTreatmentCount =
    cleanReportValues(values).electrotherapy.length +
    cleanReportValues(values).exerciseTherapy.length;

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="patientName">Patient name *</Label>
          <Input
            id="patientName"
            autoComplete="name"
            placeholder="e.g. Priya Sharma"
            value={values.patientName}
            onChange={set("patientName")}
            aria-invalid={!!errors.patientName}
            aria-describedby={errors.patientName ? "patientName-error" : undefined}
            className={inputClass(errors.patientName)}
          />
          <FieldError message={errors.patientName} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="age">Age (years) *</Label>
          <Input
            id="age"
            type="number"
            inputMode="numeric"
            min="0"
            max="150"
            step="1"
            placeholder="e.g. 42"
            value={Number.isNaN(values.age) ? "" : values.age}
            onChange={(e) => {
              const raw = e.target.value;
              setValues((v) => ({ ...v, age: raw === "" ? NaN : Number(raw) }));
              setErrors((prev) => ({ ...prev, age: undefined }));
            }}
            aria-invalid={!!errors.age}
            className={inputClass(errors.age)}
          />
          <FieldError message={errors.age} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="phone">Phone number *</Label>
          <Input
            id="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="e.g. 98765 43210"
            value={values.phone}
            onChange={set("phone")}
            aria-invalid={!!errors.phone}
            className={inputClass(errors.phone)}
          />
          <FieldError message={errors.phone} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="gender">Gender *</Label>
          <Select
            value={values.gender || undefined}
            onValueChange={(v) => {
              setValues((prev) => ({ ...prev, gender: v }));
              setErrors((prev) => ({ ...prev, gender: undefined }));
            }}
          >
            <SelectTrigger id="gender" aria-invalid={!!errors.gender} className={inputClass(errors.gender)}>
              <SelectValue placeholder="Select gender" />
            </SelectTrigger>
            <SelectContent>
              {GENDERS.map((g) => (
                <SelectItem key={g} value={g}>{g}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldError message={errors.gender} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="remainingPayment">Remaining payment (₹)</Label>
          <Input
            id="remainingPayment"
            type="number"
            inputMode="decimal"
            min="0"
            step="1"
            placeholder="0"
            value={values.remainingPayment || ""}
            onChange={(e) => {
              const raw = e.target.value;
              setValues((v) => ({ ...v, remainingPayment: raw === "" ? 0 : Number(raw) }));
              setErrors((prev) => ({ ...prev, remainingPayment: undefined }));
            }}
            aria-invalid={!!errors.remainingPayment}
            className={inputClass(errors.remainingPayment)}
          />
          <FieldError message={errors.remainingPayment} />
        </div>

        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="problem">Problem / chief complaint *</Label>
          <Textarea
            id="problem"
            placeholder="e.g. Lower back pain for 3 weeks, worse in the morning"
            value={values.problem}
            onChange={set("problem")}
            aria-invalid={!!errors.problem}
            className={inputClass(errors.problem)}
          />
          <SuggestionChips
            suggestions={PROBLEM_SUGGESTIONS}
            value={values.problem}
            onChange={(next) => {
              setValues((v) => ({ ...v, problem: next }));
              setErrors((prev) => ({ ...prev, problem: undefined }));
            }}
            ariaLabel="Common problem suggestions"
          />
          <FieldError message={errors.problem} />
        </div>

        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="injuryHistory">Injury history</Label>
          <Textarea
            id="injuryHistory"
            placeholder="Any previous injuries, surgeries, or relevant history (optional)"
            value={values.injuryHistory}
            onChange={set("injuryHistory")}
          />
        </div>

        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="notes">Notes</Label>
          <Textarea
            id="notes"
            placeholder="Clinical notes, observations, treatment plan (optional)"
            value={values.notes}
            onChange={set("notes")}
          />
        </div>
      </div>

      <section className="rounded-xl border border-border bg-card/50">
        <button
          type="button"
          aria-expanded={reportOpen}
          onClick={() => setReportOpen((open) => !open)}
          className="flex min-h-[52px] w-full items-center gap-2 px-4 py-3 text-left"
        >
          <FileText className="h-5 w-5 shrink-0" aria-hidden />
          <span className="flex-1">
            <span className="block text-[15px] font-semibold text-foreground">
              PT Report <span className="font-normal text-muted-foreground">(optional)</span>
            </span>
            <span className="block text-[13px] text-muted-foreground">
              {reportOpen
                ? "Fill the plan now — it saves with the patient and can go straight to their WhatsApp."
                : reportTreatmentCount > 0
                  ? `${reportTreatmentCount} treatment${reportTreatmentCount === 1 ? "" : "s"} selected — tap to view or edit.`
                  : "Height, observation, treatments and advice — tap to add."}
            </span>
          </span>
          <ChevronDown
            className={cn("h-5 w-5 shrink-0 transition-transform", reportOpen && "rotate-180")}
            aria-hidden
          />
        </button>
        {reportOpen && (
          <div className="border-t border-border px-4 py-5">
            <PtReportFields
              values={values}
              onChange={(report) => setValues((v) => ({ ...v, ...report }))}
              idPrefix="patient-report"
            />
          </div>
        )}
      </section>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button type="submit" size="lg" className="w-full sm:w-auto sm:min-w-44" disabled={saving !== false}>
          {saving === "save" ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Saving…
            </>
          ) : isEditing ? (
            "Save changes"
          ) : (
            "Save Patient"
          )}
        </Button>
        <Button
          type="button"
          size="lg"
          disabled={saving !== false}
          onClick={handleSaveAndSend}
          className="w-full bg-[#25D366] text-[#0b2e1a] hover:bg-[#1ebe5b] sm:w-auto sm:min-w-44"
        >
          {saving === "whatsapp" ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Saving…
            </>
          ) : (
            <>
              <MessageCircle className="h-4 w-4" aria-hidden />
              Save &amp; Send on WhatsApp
            </>
          )}
        </Button>
      </div>
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        “Save &amp; Send on WhatsApp” saves the patient and report, then opens WhatsApp in the
        registered number’s chat with the report filled in and the PDF downloaded to attach. You
        tap Send inside WhatsApp — it doesn’t send by itself.
      </p>
    </form>
  );
}
