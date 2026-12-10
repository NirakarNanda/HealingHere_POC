import type { Patient, TreatmentEntry } from "@/types/patient";
import {
  CLINIC_NAME,
  DOCTOR_NAME,
  cleanTreatments,
  formatReportDate,
  reportAge,
} from "./report";

/**
 * Programmatic A4 PDF of the PT Report (jsPDF, no html2canvas).
 * Mirrors the print view layout: header, patient details, problem,
 * observation, PT management tables, advice, signature line.
 * Black on white, always exactly ONE page: the layout is measured first
 * at natural size, then redrawn scaled down if it would overflow —
 * shrunk, never truncated and never split across pages.
 */

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 12;
const CONTENT_W = PAGE_W - MARGIN * 2;
const BOTTOM = PAGE_H - 12;

/** Fetch the clinic logo as a data URL; PDF still generates without it. */
async function loadLogoDataUrl(): Promise<string | null> {
  try {
    if (typeof fetch === "undefined" || typeof window === "undefined") return null;
    const res = await fetch("/logo-emblem.png");
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

type JsPdfDoc = InstanceType<(typeof import("jspdf"))["jsPDF"]>;

/**
 * Lay out the whole report on `doc` at the given scale (1 = natural size).
 * When `draw` is false nothing is painted — the pass only measures, and the
 * returned y is the total content height. No page breaks are ever added.
 */
function layoutReport(
  doc: JsPdfDoc,
  patient: Patient,
  logo: string | null,
  scale: number,
  draw: boolean
): number {
  const s = scale;
  let y = MARGIN;

  const setFont = (size: number, style: "normal" | "bold" = "normal") => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size * s);
    doc.setTextColor(0, 0, 0);
  };
  const text = (value: string, x: number, ty: number, opts?: { align: "right" }) => {
    if (draw) doc.text(value, x, ty, opts);
  };
  const line = (x1: number, x2: number, ly: number, grey: number, width: number) => {
    if (!draw) return;
    doc.setDrawColor(grey, grey, grey);
    doc.setLineWidth(width);
    doc.line(x1, ly, x2, ly);
  };

  /** Wrapped paragraph; advances y past it. */
  const paragraph = (value: string, size = 10.5, lineHeight = 5) => {
    setFont(size);
    const lines = doc.splitTextToSize(value, CONTENT_W) as string[];
    for (const l of lines) {
      text(l, MARGIN, y);
      y += lineHeight * s;
    }
  };

  const sectionHeading = (title: string) => {
    y += 3.5 * s;
    setFont(11.5, "bold");
    text(title, MARGIN, y);
    y += 2 * s;
    line(MARGIN, MARGIN + CONTENT_W, y, 0, 0.35);
    y += 5 * s;
  };

  const treatmentTable = (title: string, entries: TreatmentEntry[]) => {
    if (entries.length === 0) return;
    y += 2 * s;
    setFont(10.5, "bold");
    text(title, MARGIN, y);
    y += 4.6 * s;

    const treatmentW = CONTENT_W * 0.55;
    const instructionsX = MARGIN + treatmentW + 4;
    const instructionsW = CONTENT_W - treatmentW - 4;

    setFont(9.5, "bold");
    text("Treatments", MARGIN, y);
    text("Instructions", instructionsX, y);
    y += 1.8 * s;
    line(MARGIN, MARGIN + CONTENT_W, y, 120, 0.25);
    y += 4.4 * s;

    for (const entry of entries) {
      setFont(10.5);
      const tLines = doc.splitTextToSize(entry.treatment, treatmentW) as string[];
      const iLines = entry.instructions
        ? (doc.splitTextToSize(entry.instructions, instructionsW) as string[])
        : [];
      const rowLines = Math.max(tLines.length, iLines.length, 1);
      tLines.forEach((l, i) => text(l, MARGIN, y + i * 4.8 * s));
      iLines.forEach((l, i) => text(l, instructionsX, y + i * 4.8 * s));
      y += (rowLines * 4.8 + 2.2) * s;
      line(MARGIN, MARGIN + CONTENT_W, y - 1.2 * s, 200, 0.2);
      y += 2.2 * s;
    }
  };

  /* ---------------- Header: logo left, clinic/doctor right ---------------- */
  const headerTop = y;
  const logoSize = 16 * s;
  if (logo && draw) {
    try {
      doc.addImage(logo, "PNG", MARGIN, headerTop, logoSize, logoSize);
    } catch {
      // Logo is decorative; never block the report on it.
    }
  }
  const headerTextX = logo ? MARGIN + logoSize + 5 : MARGIN;
  setFont(14, "bold");
  const clinicLines = doc.splitTextToSize(
    CLINIC_NAME,
    PAGE_W - MARGIN - headerTextX
  ) as string[];
  clinicLines.forEach((l, i) => text(l, headerTextX, headerTop + (6 + i * 6) * s));
  setFont(11.5, "bold");
  text(DOCTOR_NAME, headerTextX, headerTop + (7 + clinicLines.length * 6) * s);
  y = headerTop + Math.max(19, 9 + clinicLines.length * 6 + 5) * s;
  line(MARGIN, MARGIN + CONTENT_W, y, 0, 0.5);
  y += 6.5 * s;

  /* ---------------- Patient details ---------------- */
  setFont(11.5, "bold");
  text("PATIENT DETAILS", MARGIN, y);
  y += 6 * s;

  const leftDetails: Array<[string, string]> = [
    ["Name", patient.patientName],
    ["Phone", patient.phone],
    ["Date Joined", formatReportDate(patient.createdAt)],
  ];
  const rightDetails: Array<[string, string]> = [
    ["Age", reportAge(patient)],
    ["Height", patient.height?.trim() ?? ""],
    ["Weight", patient.weight?.trim() ?? ""],
  ];
  const detailRow = (x: number, width: number, label: string, value: string, rowY: number) => {
    if (!value) return;
    setFont(10.5, "bold");
    const labelText = `${label}: `;
    text(labelText, x, rowY);
    setFont(10.5);
    const labelW = doc.getTextWidth(labelText);
    const valueLines = doc.splitTextToSize(value, width - labelW) as string[];
    valueLines.forEach((l, i) => text(l, x + labelW, rowY + i * 4.8 * s));
  };
  const rows = Math.max(leftDetails.length, rightDetails.length);
  for (let i = 0; i < rows; i++) {
    if (leftDetails[i]) detailRow(MARGIN, CONTENT_W * 0.58, leftDetails[i][0], leftDetails[i][1], y);
    if (rightDetails[i])
      detailRow(MARGIN + CONTENT_W * 0.62, CONTENT_W * 0.38, rightDetails[i][0], rightDetails[i][1], y);
    y += 5.4 * s;
  }

  /* ---------------- Clinical sections ---------------- */
  if (patient.problem?.trim()) {
    sectionHeading("PROBLEM");
    paragraph(patient.problem.trim());
  }
  if (patient.observation?.trim()) {
    sectionHeading("ON OBSERVATION");
    paragraph(patient.observation.trim());
  }

  const electro = cleanTreatments(patient.electrotherapy);
  const exercise = cleanTreatments(patient.exerciseTherapy);
  if (electro.length || exercise.length) {
    sectionHeading("PT MANAGEMENT");
    treatmentTable("ELECTROTHERAPY", electro);
    treatmentTable("EXERCISE THERAPY", exercise);
  }

  if (patient.advice?.trim()) {
    sectionHeading("ADVICE");
    paragraph(patient.advice.trim());
  }

  /* ---------------- Signature ---------------- */
  y += 12 * s;
  const sigX = PAGE_W - MARGIN - 55;
  line(sigX, PAGE_W - MARGIN, y, 0, 0.35);
  y += 5.5 * s;
  setFont(10.5, "bold");
  text(DOCTOR_NAME.toUpperCase(), PAGE_W - MARGIN, y, { align: "right" });

  return y;
}

export async function generateReportPdf(patient: Patient): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const logo = await loadLogoDataUrl();
  const newDoc = () => new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });

  // Pass 1: measure at natural size. Pass 2: redraw scaled to fit one page.
  // Text wrapping depends on font size, so a scaled redraw can only get
  // shorter than the linear estimate — the 0.98 factor covers rounding.
  const naturalHeight = layoutReport(newDoc(), patient, logo, 1, false);
  const scale = Math.min(1, ((BOTTOM - MARGIN) / (naturalHeight - MARGIN)) * 0.98);

  const doc = newDoc();
  layoutReport(doc, patient, logo, scale, true);
  return doc.output("blob");
}
