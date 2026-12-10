/**
 * Shared TypeScript types for the API layer.
 */

export interface TreatmentEntry {
  treatment: string;
  instructions: string;
}

export interface PatientPayload {
  localId: string;
  patientName: string;
  /** Age in whole years. Replaced dateOfBirth (2026-09-22). */
  age: number;
  phone: string;
  gender: string;
  problem: string;
  injuryHistory: string;
  notes: string;
  /** ₹ still owed by the patient */
  remainingPayment: number;
  /** PT Report fields (2026-12-10); optional for older clients. */
  height?: string;
  weight?: string;
  observation?: string;
  advice?: string;
  electrotherapy?: TreatmentEntry[];
  exerciseTherapy?: TreatmentEntry[];
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
}

export type SyncItemStatus = 'SYNCED' | 'FAILED';

export interface SyncResultItem {
  localId: string;
  status: SyncItemStatus;
  serverId?: string;
  error?: string;
}

export interface SessionUser {
  username: string;
  name: string;
}

// Augment express-session so req.session.user is typed.
declare module 'express-session' {
  interface SessionData {
    user?: SessionUser;
  }
}
