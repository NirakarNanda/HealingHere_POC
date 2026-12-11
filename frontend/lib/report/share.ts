import type { Patient } from "@/types/patient";
import { buildWhatsappCaption, buildWhatsappUrl, reportFileName } from "./report";
import { generateReportPdf } from "./report-pdf";

/**
 * WhatsApp sending for the PT Report.
 *
 * There is no auto-send: the doctor always confirms inside WhatsApp, and
 * wa.me can never attach a PDF — that is a WhatsApp limitation.
 * - Preferred (touch devices / iPad): generate the PDF and open the
 *   native share sheet with the file attached — the patient receives the
 *   PDF first, then the short caption with their name. The doctor picks
 *   WhatsApp + patient in the sheet.
 * - Desktop: share sheets don't reliably offer WhatsApp, so the PDF
 *   downloads and a wa.me link opens the patient's chat with the same
 *   short caption — the doctor attaches the downloaded PDF there.
 * No WhatsApp message ever carries the full report text or the long
 * Google review URL; the review link lives inside the PDF footer.
 */

export type WhatsappShareOutcome =
  | "shared" // share sheet completed
  | "cancelled" // doctor dismissed the share sheet — do nothing more
  | "fallback" // PDF downloaded + wa.me opened
  | "fallback-blocked"; // PDF downloaded, but the browser blocked wa.me

export type WhatsappDirectOutcome =
  | "shared" // share sheet completed (touch path)
  | "cancelled" // doctor dismissed the share sheet — do nothing more
  | "opened" // wa.me chat opened in the pre-opened window + PDF downloaded
  | "blocked" // browser blocked the window; caller shows a tappable fallback
  | "opened-no-pdf"; // chat opened, but PDF generation failed

/** Touch devices get the native share sheet (iPad WhatsApp attach path). */
function canSharePdfOnTouch(file: File): boolean {
  if (typeof navigator === "undefined" || navigator.maxTouchPoints <= 0) return false;
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  return typeof nav.share === "function" && nav.canShare?.({ files: [file] }) === true;
}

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
 * Free Save & Send flow. Touch devices first try the native share sheet
 * with the PDF attached (PDF-then-name in the chat); a cancelled sheet
 * ends here — nothing else opens. Any other share failure, or a
 * non-touch device, falls back to downloading the PDF and navigating the
 * pre-opened window into the patient's WhatsApp chat with the short
 * caption. The doctor taps Send inside WhatsApp — this is not auto-send,
 * and wa.me cannot attach the PDF itself.
 */
export async function sendReportToWhatsappChat(
  patient: Patient,
  chatWindow: Window | null
): Promise<WhatsappDirectOutcome> {
  let pdfOk = true;
  let blob: Blob | null = null;
  try {
    blob = await generateReportPdf(patient);
  } catch {
    pdfOk = false;
  }

  if (blob) {
    const file = new File([blob], reportFileName(patient), { type: "application/pdf" });
    if (canSharePdfOnTouch(file)) {
      try {
        await navigator.share({
          files: [file],
          title: `PT Report — ${patient.patientName}`,
          text: buildWhatsappCaption(patient),
        });
        chatWindow?.close();
        return "shared";
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          chatWindow?.close();
          return "cancelled";
        }
        // Any other share failure falls through to download + wa.me.
      }
    }
    downloadBlob(blob, reportFileName(patient));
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
        text: buildWhatsappCaption(patient),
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
