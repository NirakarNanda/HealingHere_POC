import type { Patient, TreatmentEntry } from "@/types/patient";
import {
  CLINIC_ADDRESS,
  CLINIC_NAME,
  CLINIC_PHONE,
  DOCTOR_CREDENTIALS,
  DOCTOR_NAME,
  DOCTOR_REG,
  GOOGLE_REVIEW_URL,
  REVIEW_REQUEST_TEXT,
  cleanTreatments,
  formatReportDate,
  normalizeLineBreaks,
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

  /** Wrapped paragraph; advances y past it. Real line breaks in the text
   *  (including literal "\n" typed by the doctor, normalised first) start
   *  a new line — never rendered as a literal "\n". */
  const paragraph = (value: string, size = 10.5, lineHeight = 5) => {
    setFont(size);
    for (const para of normalizeLineBreaks(value).split("\n")) {
      if (!para.trim()) {
        y += lineHeight * s;
        continue;
      }
      const lines = doc.splitTextToSize(para, CONTENT_W) as string[];
      for (const l of lines) {
        text(l, MARGIN, y);
        y += lineHeight * s;
      }
    }
  };

  /** Filled 5-point star centred at (cx, cy), outer radius r. */
  const drawStar = (cx: number, cy: number, r: number) => {
    if (!draw) return;
    const inner = r * 0.382;
    const points: Array<[number, number]> = [];
    for (let i = 0; i < 10; i++) {
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? r : inner;
      points.push([cx + rad * Math.cos(angle), cy + rad * Math.sin(angle)]);
    }
    const segments = points.map((p, i) => {
      const next = points[(i + 1) % points.length];
      return [next[0] - p[0], next[1] - p[1]] as [number, number];
    });
    doc.setFillColor(212, 175, 55); // gold
    doc.setDrawColor(212, 175, 55);
    doc.lines(segments, points[0][0], points[0][1], [1, 1], "FD", true);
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
  // Right-aligned clinic block; logo stays on the left.
  const headerRight = PAGE_W - MARGIN;
  const headerTextW = CONTENT_W - (logo ? logoSize + 5 : 0);
  let headerY = headerTop + 6 * s;
  setFont(14, "bold");
  const clinicLines = doc.splitTextToSize(CLINIC_NAME, headerTextW) as string[];
  clinicLines.forEach((l) => {
    text(l, headerRight, headerY, { align: "right" });
    headerY += 6 * s;
  });
  headerY += 1 * s;
  setFont(11.5, "bold");
  text(DOCTOR_NAME, headerRight, headerY, { align: "right" });
  headerY += 5 * s;
  setFont(10);
  text(DOCTOR_CREDENTIALS, headerRight, headerY, { align: "right" });
  headerY += 4.6 * s;
  text(DOCTOR_REG, headerRight, headerY, { align: "right" });
  headerY += 4.6 * s;
  const addressLines = doc.splitTextToSize(CLINIC_ADDRESS, headerTextW) as string[];
  addressLines.forEach((l) => {
    text(l, headerRight, headerY, { align: "right" });
    headerY += 4.6 * s;
  });
  text(CLINIC_PHONE, headerRight, headerY, { align: "right" });
  y = Math.max(headerTop + 19 * s, headerY + 2.5 * s);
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
  y += 4.6 * s;
  setFont(9.5);
  text(`${DOCTOR_CREDENTIALS} · ${DOCTOR_REG}`, PAGE_W - MARGIN, y, {
    align: "right",
  });

  /* ---------------- Footer: Google review block ----------------
   * Centred block: Google "G" mark (white circle, blue G — drawn, no
   * trademark image), review request text, then 5 gold stars below it.
   * Only "Click here" is the link (blue + underlined) — the long URL
   * itself is never printed. jsPDF Helvetica has no ★ glyph, so the
   * stars are drawn polygons, never a ★ character. */
  y += 9 * s;
  const footerTop = y - 5 * s;
  line(MARGIN, MARGIN + CONTENT_W, footerTop, 200, 0.2);
  const cx = PAGE_W / 2;
  const circleR = 3.6 * s;
  const circleCy = y + 4.2 * s;
  if (draw) {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(180, 180, 180);
    doc.setLineWidth(0.25);
    doc.circle(cx, circleCy, circleR, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11 * s);
    doc.setTextColor(66, 133, 244);
    doc.text("G", cx, circleCy, { align: "center", baseline: "middle" });
    doc.setTextColor(0, 0, 0);
  }
  const reviewY = circleCy + circleR + 4.6 * s;
  setFont(10.5);
  const clickText = "Click here";
  const reviewLine = `${REVIEW_REQUEST_TEXT} — ${clickText}`;
  const reviewW = doc.getTextWidth(reviewLine);
  const reviewX = (PAGE_W - reviewW) / 2;
  const clickW = doc.getTextWidth(clickText);
  const clickX = reviewX + reviewW - clickW;
  text(REVIEW_REQUEST_TEXT + " — ", reviewX, reviewY);
  if (draw) {
    doc.setTextColor(21, 101, 192);
    doc.text(clickText, clickX, reviewY);
    doc.setDrawColor(21, 101, 192);
    doc.setLineWidth(0.2);
    doc.line(clickX, reviewY + 0.8 * s, clickX + clickW, reviewY + 0.8 * s);
    doc.setTextColor(0, 0, 0);
    // Link annotation covers only the "Click here" text.
    doc.link(clickX, reviewY - 3.6 * s, clickW, 5.2 * s, { url: GOOGLE_REVIEW_URL });
  }
  const starR = 2.3 * s;
  const starCy = reviewY + 5.2 * s;
  const starGap = 6.4 * s;
  const starStartX = cx - 2 * starGap;
  for (let i = 0; i < 5; i++) drawStar(starStartX + i * starGap, starCy, starR);
  const footerBottom = starCy + starR + 1.5 * s;

  return footerBottom;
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
