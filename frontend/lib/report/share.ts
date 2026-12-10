import type { Patient } from "@/types/patient";
import { buildWhatsappUrl, reportFileName } from "./report";
import { generateReportPdf } from "./report-pdf";

/**
 * WhatsApp sending for the PT Report.
 *
 * There is no auto-send: the doctor always confirms inside WhatsApp.
 * - Preferred (iPad Safari): generate the PDF and open the native share
 *   sheet with the file attached — the doctor picks WhatsApp + patient.
 * - Fallback: download the PDF and open a wa.me link to the patient's
 *   number with a prefilled text summary, so the PDF can be attached
 *   manually in the chat that opens.
 */

export type WhatsappShareOutcome =
  | "shared" // share sheet completed
  | "cancelled" // doctor dismissed the share sheet — do nothing more
  | "fallback" // PDF downloaded + wa.me opened
  | "fallback-blocked"; // PDF downloaded, but the browser blocked wa.me

function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function shareReportOnWhatsapp(
  patient: Patient
): Promise<WhatsappShareOutcome> {
  const blob = await generateReportPdf(patient);
  const fileName = reportFileName(patient);
  const file = new File([blob], fileName, { type: "application/pdf" });

  const nav = navigator as Navigator & {
    canShare?: (data: ShareData) => boolean;
  };
  if (typeof nav.share === "function" && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({
        files: [file],
        title: `PT Report — ${patient.patientName}`,
        text: `PT Report for ${patient.patientName}`,
      });
      return "shared";
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return "cancelled";
      // Any other share failure falls through to download + wa.me.
    }
  }

  downloadBlob(blob, fileName);
  const opened = window.open(buildWhatsappUrl(patient), "_blank", "noopener,noreferrer");
  return opened ? "fallback" : "fallback-blocked";
}
