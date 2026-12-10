/** Shared patient model for the Bijayalakshmi Physiotherapy POC. */

export type SyncStatus = "PENDING" | "SYNCING" | "SYNCED" | "FAILED";

/** One row of a PT management plan (electrotherapy or exercise therapy). */
export interface TreatmentEntry {
  treatment: string;
  /** Duration / dosage / notes, e.g. "8 MIN". May be empty. */
  instructions: string;
}

export interface Patient {
  /** UUID generated on-device at creation; idempotency key across every layer. */
  localId: string;

  patientName: string;
  /** Age in whole years. Replaced dateOfBirth everywhere (2026-09-22). */
  age: number;
  /**
   * Legacy field from records created before the age migration.
   * Still read as a fallback by resolveAge(); never written for new records.
   */
  dateOfBirth?: string;
  phone: string;
  gender: string;
  problem: string;
  injuryHistory: string;
  notes: string;
  /** ₹ still owed by the patient */
  remainingPayment: number;

  /* ---- PT Report fields (added 2026-12-10) ----
   * Optional so records created before this feature (IndexedDB, MongoDB,
   * older clients) keep validating and syncing; readers treat missing
   * values as empty. Height/weight are free text printed exactly as
   * entered, e.g. "5.2 ft" / "65 kg". */
  height?: string;
  weight?: string;
  /** "On Observation" findings, multiline. */
  observation?: string;
  advice?: string;
  electrotherapy?: TreatmentEntry[];
  exerciseTherapy?: TreatmentEntry[];

  /** ISO datetime strings */
  createdAt: string;
  updatedAt: string;

  syncStatus: SyncStatus;
  syncAttempts: number;
  lastSyncAttempt?: string;
  syncedAt?: string;
  /** Last backend/sheet error, shown on the detail view when sync FAILED. */
  lastSyncError?: string;

  /** Backend MongoDB _id, set once the record syncs. */
  serverId?: string;
}

/** PT Report fields the doctor edits in the report section. */
export type PatientReportValues = Required<
  Pick<Patient, "height" | "weight" | "observation" | "advice" | "electrotherapy" | "exerciseTherapy">
>;

/**
 * Fields the doctor enters on the patient form — including the PT Report
 * section, so a new patient and their report save in one go (2026-12-10).
 */
export type PatientFormValues = Pick<
  Patient,
  "patientName" | "age" | "phone" | "gender" | "problem" | "injuryHistory" | "notes" | "remainingPayment"
> &
  PatientReportValues;

/** Everything editable after creation (patient form + PT report). */
export type PatientEditableValues = PatientFormValues;

export type PatientSyncPatch = Partial<
  Pick<Patient, "syncStatus" | "syncAttempts" | "lastSyncAttempt" | "syncedAt" | "serverId" | "updatedAt">
> & {
  /** Last backend/sheet error, shown on the detail view when sync FAILED. */
  lastSyncError?: string;
};
