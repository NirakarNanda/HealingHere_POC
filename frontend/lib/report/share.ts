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

export type WhatsappDirectOutcome =
  | "opened" // wa.me chat opened in the pre-opened window + PDF downloaded
  | "blocked" // browser blocked the window; caller shows a tappable fallback
  | "opened-no-pdf"; // chat opened, but PDF generation failed

/**
 * Open a blank window synchronously inside the click handler, BEFORE any
 * async save/PDF work — otherwise popup blockers eat the wa.me window.
 * Returns null when blocked. The caller later navigates it with
 * sendReportToWhatsappChat(), or closes it if saving fails / offline.
 */
export function openWhatsappChatWindow(): Window | null {
  const chatWindow = window.open("about:blank", "_blank");
  if (chatWindow) {
    try {
      chatWindow.document.write(
        "<title>Opening WhatsApp…</title>" +
          '<p style="font-family:system-ui,sans-serif;padding:2rem">Saving the patient… ' +
          "WhatsApp will open here in a moment.</p>"
      );
      chatWindow.document.close();
    } catch {
      // Placeholder text is best-effort; navigation below is what matters.
    }
  }
  return chatWindow;
}

/**
 * Free Save & Send flow: download the one-page PDF to attach, then navigate
 * the pre-opened window straight into the registered number's WhatsApp chat
 * with the report summary prefilled. The doctor taps Send inside WhatsApp —
 * this is not auto-send, and wa.me cannot attach the PDF itself.
 */
export async function sendReportToWhatsappChat(
  patient: Patient,
  chatWindow: Window | null
): Promise<WhatsappDirectOutcome> {
  let pdfOk = true;
  try {
    const blob = await generateReportPdf(patient);
    downloadBlob(blob, reportFileName(patient));
  } catch {
    pdfOk = false;
  }

  const url = buildWhatsappUrl(patient);
  if (chatWindow && !chatWindow.closed) {
    chatWindow.location.href = url;
    return pdfOk ? "opened" : "opened-no-pdf";
  }
  // No pre-opened window (blocked, or closed during save): try once more —
  // usually still blocked outside a click, caller shows a fallback link.
  const opened = window.open(url, "_blank", "noopener,noreferrer");
  if (!opened) return "blocked";
  return pdfOk ? "opened" : "opened-no-pdf";
}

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
