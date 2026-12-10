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
 * Black on white, multi-page when the plan is long.
 */

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 15;
const CONTENT_W = PAGE_W - MARGIN * 2;
const BOTTOM = PAGE_H - 15;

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

export async function generateReportPdf(patient: Patient): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  const logo = await loadLogoDataUrl();

  let y = MARGIN;

  const ensureSpace = (needed: number) => {
    if (y + needed > BOTTOM) {
      doc.addPage();
      y = MARGIN;
    }
  };

  const setFont = (size: number, style: "normal" | "bold" = "normal") => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    doc.setTextColor(0, 0, 0);
  };

  /** Wrapped paragraph; returns after advancing y past it. */
  const paragraph = (text: string, size = 10.5, lineHeight = 5.2, bold = false) => {
    setFont(size, bold ? "bold" : "normal");
    const lines = doc.splitTextToSize(text, CONTENT_W) as string[];
    for (const line of lines) {
      ensureSpace(lineHeight);
      doc.text(line, MARGIN, y);
      y += lineHeight;
    }
  };

  const sectionHeading = (title: string) => {
    ensureSpace(12);
    y += 4;
    setFont(12, "bold");
    doc.text(title, MARGIN, y);
    y += 2.2;
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.35);
    doc.line(MARGIN, y, MARGIN + CONTENT_W, y);
    y += 5.5;
  };

  const treatmentTable = (title: string, entries: TreatmentEntry[]) => {
    if (entries.length === 0) return;
    ensureSpace(16);
    y += 2;
    setFont(11, "bold");
    doc.text(title, MARGIN, y);
    y += 5;

    const treatmentW = CONTENT_W * 0.55;
    const instructionsX = MARGIN + treatmentW + 4;
    const instructionsW = CONTENT_W - treatmentW - 4;

    const headerRow = () => {
      ensureSpace(8);
      setFont(9.5, "bold");
      doc.text("Treatments", MARGIN, y);
      doc.text("Instructions", instructionsX, y);
      y += 1.8;
      doc.setDrawColor(120, 120, 120);
      doc.setLineWidth(0.25);
      doc.line(MARGIN, y, MARGIN + CONTENT_W, y);
      y += 4.6;
    };
    headerRow();

    for (const entry of entries) {
      setFont(10.5);
      const tLines = doc.splitTextToSize(entry.treatment, treatmentW) as string[];
      const iLines = entry.instructions
        ? (doc.splitTextToSize(entry.instructions, instructionsW) as string[])
        : [];
      const rowLines = Math.max(tLines.length, iLines.length, 1);
      const rowH = rowLines * 5 + 2.4;
      if (y + rowH > BOTTOM) {
        doc.addPage();
        y = MARGIN;
        headerRow();
      }
      setFont(10.5);
      tLines.forEach((line, i) => doc.text(line, MARGIN, y + i * 5));
      iLines.forEach((line, i) => doc.text(line, instructionsX, y + i * 5));
      y += rowH - 2.4;
      doc.setDrawColor(200, 200, 200);
      doc.setLineWidth(0.2);
      doc.line(MARGIN, y + 1.2, MARGIN + CONTENT_W, y + 1.2);
      y += 4.6;
    }
  };

  /* ---------------- Header: logo left, clinic/doctor right ---------------- */
  const headerTop = y;
  if (logo) {
    try {
      doc.addImage(logo, "PNG", MARGIN, headerTop, 18, 18);
    } catch {
      // Logo is decorative; never block the report on it.
    }
  }
  const headerTextX = logo ? MARGIN + 23 : MARGIN;
  setFont(14, "bold");
  const clinicLines = doc.splitTextToSize(
    CLINIC_NAME,
    PAGE_W - MARGIN - headerTextX
  ) as string[];
  clinicLines.forEach((line, i) => doc.text(line, headerTextX, headerTop + 6 + i * 6));
  setFont(11.5, "bold");
  doc.text(DOCTOR_NAME, headerTextX, headerTop + 6 + clinicLines.length * 6 + 1);
  y = headerTop + Math.max(20, 8 + clinicLines.length * 6 + 6);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.5);
  doc.line(MARGIN, y, MARGIN + CONTENT_W, y);
  y += 7;

  /* ---------------- Patient details ---------------- */
  setFont(12, "bold");
  doc.text("PATIENT DETAILS", MARGIN, y);
  y += 6.5;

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
    doc.text(labelText, x, rowY);
    setFont(10.5);
    const valueLines = doc.splitTextToSize(
      value,
      width - doc.getTextWidth(labelText)
    ) as string[];
    valueLines.forEach((line, i) =>
      doc.text(line, x + doc.getTextWidth(labelText), rowY + i * 5)
    );
  };
  const rows = Math.max(leftDetails.length, rightDetails.length);
  for (let i = 0; i < rows; i++) {
    ensureSpace(6);
    if (leftDetails[i]) detailRow(MARGIN, CONTENT_W * 0.58, leftDetails[i][0], leftDetails[i][1], y);
    if (rightDetails[i])
      detailRow(MARGIN + CONTENT_W * 0.62, CONTENT_W * 0.38, rightDetails[i][0], rightDetails[i][1], y);
    y += 5.6;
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
  ensureSpace(28);
  y += 14;
  const sigX = PAGE_W - MARGIN - 55;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.35);
  doc.line(sigX, y, PAGE_W - MARGIN, y);
  y += 5.5;
  setFont(10.5, "bold");
  doc.text(DOCTOR_NAME.toUpperCase(), PAGE_W - MARGIN, y, { align: "right" });

  return doc.output("blob");
}
