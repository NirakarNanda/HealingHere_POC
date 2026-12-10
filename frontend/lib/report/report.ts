import type { Patient, PatientReportValues, TreatmentEntry } from "@/types/patient";
import { resolveAge } from "@/lib/patients/age";

/**
 * PT Report — shared constants + pure helpers.
 *
 * Treatment lists come from the clinic's handwritten note (2026-12-10).
 * "Micro" and "Ultra Raiz" are kept exactly as written there until the
 * clinic confirms the intended spellings.
 */

export const CLINIC_NAME = "Bijayalakshmi Physiotherapy Clinic";
export const DOCTOR_NAME = "Dr. Abhilash Nanda";
export const DOCTOR_CREDENTIALS = "BPT, MPT (Orthopedic)";
export const DOCTOR_REG = "Reg-PT00369";
export const CLINIC_ADDRESS =
  "Sonepur, Patabhadi, near RTO office, Sonepur, Odisha 767017";
/** Clinic phone — also the WhatsApp number reports are sent from. */
export const CLINIC_PHONE = "+91 8093284536";
export const GOOGLE_REVIEW_URL =
  "https://www.google.com/maps/place/Bijayalakshmi+physiotherapy+clinic(Dr+Abhilash+NandaPT)/@20.8418913,83.8991438,17z/data=!4m8!3m7!1s0x3a23f330557aa273:0x34182999ff11a86f!8m2!3d20.8418913!4d83.8991438!9m1!1b1!16s%2Fg%2F11rt_sgp1x?entry=ttu&g_ep=EgoyMDI2MTIwNy4wIKXMDSoASAFQAw%3D%3D";
export const REVIEW_REQUEST_TEXT =
  "Happy with your treatment? Rate us 5 stars on Google";

export const ELECTROTHERAPY_TREATMENTS = [
  "IFT",
  "TENS",
  "Ultrasound",
  "IR",
  "Traction (Cervical)",
  "Traction (Lumbar)",
  "Laser",
  "MS (Muscle Stimulator)",
  "VMS",
  "Micro",
  "Ultra Raiz",
  "Russian Current",
  "Diadynamic",
] as const;

export const EXERCISE_THERAPY_TREATMENTS = [
  "Resisted Exercise",
  "Muscle Strengthening Exercise",
  "MET",
  "PNF",
  "Flexibility and Stretching",
  "Balance and Neuromuscular Training",
] as const;

/** Trim + drop blank rows so saved/printed reports never carry empty entries. */
export function cleanTreatments(entries?: TreatmentEntry[] | null): TreatmentEntry[] {
  if (!Array.isArray(entries)) return [];
  return entries
    .map((e) => ({
      treatment: (e?.treatment ?? "").trim(),
      instructions: (e?.instructions ?? "").trim(),
    }))
    .filter((e) => e.treatment.length > 0);
}

/** Empty PT Report section, for a brand-new patient. */
export function blankReportValues(): PatientReportValues {
  return {
    height: "",
    weight: "",
    observation: "",
    advice: "",
    electrotherapy: [],
    exerciseTherapy: [],
  };
}

/** Report section values prefilled from a saved record (missing = empty). */
export function reportValuesFromPatient(patient: Patient): PatientReportValues {
  return {
    height: patient.height ?? "",
    weight: patient.weight ?? "",
    observation: patient.observation ?? "",
    advice: patient.advice ?? "",
    electrotherapy: cleanTreatments(patient.electrotherapy),
    exerciseTherapy: cleanTreatments(patient.exerciseTherapy),
  };
}

/** Trim + drop blank treatment rows before saving / sending. */
export function cleanReportValues(values: PatientReportValues): PatientReportValues {
  return {
    height: values.height.trim(),
    weight: values.weight.trim(),
    observation: values.observation.trim(),
    advice: values.advice.trim(),
    electrotherapy: cleanTreatments(values.electrotherapy),
    exerciseTherapy: cleanTreatments(values.exerciseTherapy),
  };
}

/** "TENS (8 MIN); IFT" — readable one-line form used for Sheets + summaries. */
export function serializeTreatments(entries?: TreatmentEntry[] | null): string {
  return cleanTreatments(entries)
    .map((e) => (e.instructions ? `${e.treatment} (${e.instructions})` : e.treatment))
    .join("; ");
}

/** Date joined, as printed on the report (dd/mm/yyyy, en-IN). */
export function formatReportDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function reportAge(patient: Pick<Patient, "age" | "dateOfBirth">): string {
  const age = resolveAge(patient);
  return age === undefined ? "" : String(age);
}

/**
 * Normalise a stored phone number for wa.me (digits only, with country code).
 * Clinic numbers are Indian: a bare 10-digit mobile gets the 91 prefix, a
 * leading 0 trunk prefix is dropped, and an explicit +<country> is honoured.
 */
export function whatsappPhone(phone: string): string {
  let digits = (phone ?? "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  return digits;
}

/**
 * Can this registered number receive a WhatsApp message via wa.me?
 * Returns an error message to show on the phone field, or null when usable.
 * Indian mobiles are 10 digits starting 6–9 (91 prefix added by
 * whatsappPhone); an explicit +<country> number is honoured as entered.
 */
export function whatsappPhoneError(phone: string): string | null {
  const trimmed = (phone ?? "").trim();
  if (!trimmed) return "Enter the patient's WhatsApp number to send the report.";
  const digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+") && !digits.startsWith("91")) {
    return digits.length >= 8 && digits.length <= 15
      ? null
      : "This number doesn't look like a valid WhatsApp number.";
  }
  const normalised = whatsappPhone(trimmed);
  return /^91[6-9]\d{9}$/.test(normalised)
    ? null
    : "Enter a valid 10-digit mobile number for WhatsApp.";
}

/** Plain-text summary of the report for the wa.me fallback message. */
export function buildWhatsappSummary(patient: Patient): string {
  const lines: string[] = [
    `*${CLINIC_NAME}*`,
    `PT Report — ${patient.patientName}`,
  ];
  const meta: string[] = [];
  const age = reportAge(patient);
  if (age) meta.push(`Age: ${age}`);
  if (patient.height?.trim()) meta.push(`Height: ${patient.height.trim()}`);
  if (patient.weight?.trim()) meta.push(`Weight: ${patient.weight.trim()}`);
  const joined = formatReportDate(patient.createdAt);
  if (joined) meta.push(`Date joined: ${joined}`);
  if (meta.length) lines.push(meta.join(" · "));

  if (patient.problem?.trim()) lines.push("", `*Problem:* ${patient.problem.trim()}`);
  if (patient.observation?.trim()) {
    lines.push("", "*On Observation:*", patient.observation.trim());
  }

  const electro = cleanTreatments(patient.electrotherapy);
  if (electro.length) {
    lines.push("", "*Electrotherapy:*");
    for (const e of electro) {
      lines.push(`• ${e.treatment}${e.instructions ? ` — ${e.instructions}` : ""}`);
    }
  }
  const exercise = cleanTreatments(patient.exerciseTherapy);
  if (exercise.length) {
    lines.push("", "*Exercise Therapy:*");
    for (const e of exercise) {
      lines.push(`• ${e.treatment}${e.instructions ? ` — ${e.instructions}` : ""}`);
    }
  }
  if (patient.advice?.trim()) lines.push("", "*Advice:*", patient.advice.trim());
  lines.push("", `— ${DOCTOR_NAME}`);
  lines.push(
    "",
    "⭐ Happy with your treatment? Please give us a 5-star review on Google:",
    GOOGLE_REVIEW_URL
  );
  return lines.join("\n");
}

export function buildWhatsappUrl(patient: Patient): string {
  const phone = whatsappPhone(patient.phone);
  const text = encodeURIComponent(buildWhatsappSummary(patient));
  return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
}

/** Safe PDF filename, e.g. "PT-Report-Priya-Sharma.pdf". */
export function reportFileName(patient: Pick<Patient, "patientName">): string {
  const safe = patient.patientName
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return safe ? `PT-Report-${safe}.pdf` : "PT-Report.pdf";
}
