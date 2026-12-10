"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  ELECTROTHERAPY_TREATMENTS,
  EXERCISE_THERAPY_TREATMENTS,
} from "@/lib/report/report";
import type { PatientReportValues, TreatmentEntry } from "@/types/patient";
import { cn } from "@/lib/utils";
import { SuggestionChip, SuggestionChips } from "./suggestion-chips";

/**
 * Shared PT Report editor fields — used by the PT Report dialog in patient
 * details AND embedded in the Add/Edit Patient form, so the checklists and
 * suggestion chips exist exactly once.
 *
 * Controlled by PatientReportValues: a ticked treatment is an entry in the
 * array (instructions may still be blank), custom exercises are the
 * exerciseTherapy entries that aren't presets (blank rows are kept while
 * editing and cleaned out on save).
 */

/* Suggestion chips: common wording, tap instead of typing. */
const OBSERVATION_SUGGESTIONS = [
  "Tenderness present", "Swelling present", "No swelling", "ROM restricted",
  "Muscle weakness", "Muscle spasm", "Stiffness present", "Gait abnormal",
  "Posture abnormal", "Numbness / tingling",
] as const;
const PAIN_SCORE_SUGGESTIONS = ["Pain 3/10", "Pain 5/10", "Pain 7/10"] as const;
const ADVICE_SUGGESTIONS = [
  "Icing after therapy", "Hot pack", "Rest", "Avoid heavy lifting",
  "Avoid prolonged sitting", "Home exercises daily", "Posture correction",
  "Drink plenty of water", "Wear knee support / belt", "Come for next session",
] as const;
const ELECTRO_INSTRUCTION_SUGGESTIONS = ["5 min", "8 min", "10 min", "15 min", "20 min"] as const;
const EXERCISE_REP_SUGGESTIONS = ["3 sets × 10 reps", "3 sets × 15 reps", "Hold 5 sec"] as const;
const EXERCISE_EXTRA_SUGGESTIONS = ["Twice daily", "Pain-free range"] as const;
const CUSTOM_EXERCISE_SUGGESTIONS = [
  "SLR", "Static Quads", "Dynamic Quads", "Heel Slides", "Quadriceps Sets",
  "CPM", "Gait Training", "Cycling", "Hamstring Stretch", "Calf Stretch",
] as const;

type Selection = Record<string, string>; // treatment -> instructions (present = ticked)

function toSelection(entries: TreatmentEntry[], presets: readonly string[]): Selection {
  const selection: Selection = {};
  for (const entry of entries) {
    if (presets.includes(entry.treatment)) selection[entry.treatment] = entry.instructions;
  }
  return selection;
}

function fromSelection(selection: Selection, presets: readonly string[]): TreatmentEntry[] {
  return presets
    .filter((treatment) => treatment in selection)
    .map((treatment) => ({ treatment, instructions: selection[treatment] }));
}

/** Duration / reps chips under a treatment instructions input. */
function InstructionChips({
  kind,
  value,
  onChange,
}: {
  kind: "electro" | "exercise";
  value: string;
  onChange: (next: string) => void;
}) {
  if (kind === "electro") {
    return (
      <SuggestionChips
        suggestions={ELECTRO_INSTRUCTION_SUGGESTIONS}
        value={value}
        onChange={onChange}
        exclusive
        ariaLabel="Duration suggestions"
        className="mt-2"
      />
    );
  }
  return (
    <div className="mt-2 space-y-1.5">
      <SuggestionChips
        suggestions={EXERCISE_REP_SUGGESTIONS}
        value={value}
        onChange={onChange}
        exclusive
        ariaLabel="Sets and reps suggestions"
      />
      <SuggestionChips
        suggestions={EXERCISE_EXTRA_SUGGESTIONS}
        value={value}
        onChange={onChange}
        ariaLabel="Exercise instruction suggestions"
      />
    </div>
  );
}

function TreatmentChecklist({
  title,
  presets,
  selection,
  onChange,
  idPrefix,
  instructionKind,
}: {
  title: string;
  presets: readonly string[];
  selection: Selection;
  onChange: (next: Selection) => void;
  idPrefix: string;
  instructionKind: "electro" | "exercise";
}) {
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </legend>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {presets.map((treatment) => {
          const checked = treatment in selection;
          const id = `${idPrefix}-${treatment.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
          return (
            <div
              key={treatment}
              className={cn(
                "rounded-lg border p-3 transition-colors",
                checked ? "border-primary/60 bg-accent/40" : "border-border bg-card"
              )}
            >
              <label htmlFor={id} className="flex min-h-[44px] cursor-pointer items-center gap-3">
                <input
                  id={id}
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => {
                    const next = { ...selection };
                    if (e.target.checked) next[treatment] = "";
                    else delete next[treatment];
                    onChange(next);
                  }}
                  className="h-5 w-5 shrink-0 accent-[hsl(var(--primary))]"
                />
                <span className="text-[15px] font-medium text-foreground">{treatment}</span>
              </label>
              {checked && (
                <>
                  <Input
                    aria-label={`Instructions for ${treatment}`}
                    placeholder={instructionKind === "electro" ? "Instructions, e.g. 8 min" : "Instructions, e.g. 3 sets × 10 reps"}
                    value={selection[treatment]}
                    onChange={(e) => onChange({ ...selection, [treatment]: e.target.value })}
                    className="mt-1"
                  />
                  <InstructionChips
                    kind={instructionKind}
                    value={selection[treatment]}
                    onChange={(next) => onChange({ ...selection, [treatment]: next })}
                  />
                </>
              )}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

export function PtReportFields({
  values,
  onChange,
  idPrefix = "report",
}: {
  values: PatientReportValues;
  onChange: (next: PatientReportValues) => void;
  /** Keeps input ids unique when the form and the dialog are both mounted. */
  idPrefix?: string;
}) {
  const set = (patch: Partial<PatientReportValues>) => onChange({ ...values, ...patch });

  const electro = toSelection(values.electrotherapy, ELECTROTHERAPY_TREATMENTS);
  const exercise = toSelection(values.exerciseTherapy, EXERCISE_THERAPY_TREATMENTS);
  const custom = values.exerciseTherapy.filter(
    (e) => !(EXERCISE_THERAPY_TREATMENTS as readonly string[]).includes(e.treatment)
  );
  const setCustom = (next: TreatmentEntry[]) =>
    set({
      exerciseTherapy: [
        ...fromSelection(exercise, EXERCISE_THERAPY_TREATMENTS),
        ...next,
      ],
    });

  return (
    <div className="space-y-6">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-height`}>Height</Label>
          <Input
            id={`${idPrefix}-height`}
            placeholder="e.g. 5.2 ft"
            value={values.height}
            onChange={(e) => set({ height: e.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-weight`}>Weight</Label>
          <Input
            id={`${idPrefix}-weight`}
            placeholder="e.g. 65 kg"
            value={values.weight}
            onChange={(e) => set({ weight: e.target.value })}
          />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor={`${idPrefix}-observation`}>On Observation</Label>
          <Textarea
            id={`${idPrefix}-observation`}
            placeholder={"e.g. ROM both knee flexion 95 degree\nPain score 5/10"}
            value={values.observation}
            onChange={(e) => set({ observation: e.target.value })}
            rows={4}
          />
          <SuggestionChips
            suggestions={PAIN_SCORE_SUGGESTIONS}
            value={values.observation}
            onChange={(observation) => set({ observation })}
            separator="\n"
            exclusive
            ariaLabel="Pain score suggestions"
          />
          <SuggestionChips
            suggestions={OBSERVATION_SUGGESTIONS}
            value={values.observation}
            onChange={(observation) => set({ observation })}
            separator="\n"
            ariaLabel="Observation suggestions"
          />
        </div>
      </div>

      <TreatmentChecklist
        title="Electrotherapy"
        presets={ELECTROTHERAPY_TREATMENTS}
        selection={electro}
        onChange={(selection) =>
          set({ electrotherapy: fromSelection(selection, ELECTROTHERAPY_TREATMENTS) })
        }
        idPrefix={`${idPrefix}-electro`}
        instructionKind="electro"
      />

      <TreatmentChecklist
        title="Exercise Therapy"
        presets={EXERCISE_THERAPY_TREATMENTS}
        selection={exercise}
        onChange={(selection) =>
          set({
            exerciseTherapy: [
              ...fromSelection(selection, EXERCISE_THERAPY_TREATMENTS),
              ...custom,
            ],
          })
        }
        idPrefix={`${idPrefix}-exercise`}
        instructionKind="exercise"
      />

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Custom exercises
        </legend>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Common exercise suggestions">
          {CUSTOM_EXERCISE_SUGGESTIONS.map((name) => {
            const added = custom.some(
              (c) => c.treatment.trim().toLowerCase() === name.toLowerCase()
            );
            return (
              <SuggestionChip
                key={name}
                label={name}
                selected={added}
                onClick={() =>
                  setCustom(
                    added
                      ? custom.filter(
                          (c) => c.treatment.trim().toLowerCase() !== name.toLowerCase()
                        )
                      : [...custom, { treatment: name, instructions: "" }]
                  )
                }
              />
            );
          })}
        </div>
        {custom.map((entry, i) => (
          <div key={i} className="rounded-lg border border-border bg-card p-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Input
                aria-label={`Custom exercise ${i + 1}`}
                placeholder="Exercise, e.g. SLR"
                value={entry.treatment}
                onChange={(e) =>
                  setCustom(custom.map((c, j) => (j === i ? { ...c, treatment: e.target.value } : c)))
                }
                className="sm:flex-1"
              />
              <Input
                aria-label={`Instructions for custom exercise ${i + 1}`}
                placeholder="Instructions"
                value={entry.instructions}
                onChange={(e) =>
                  setCustom(
                    custom.map((c, j) => (j === i ? { ...c, instructions: e.target.value } : c))
                  )
                }
                className="sm:flex-1"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={`Remove custom exercise ${i + 1}`}
                className="shrink-0 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => setCustom(custom.filter((_, j) => j !== i))}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
              </Button>
            </div>
            <InstructionChips
              kind="exercise"
              value={entry.instructions}
              onChange={(next) =>
                setCustom(custom.map((c, j) => (j === i ? { ...c, instructions: next } : c)))
              }
            />
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          onClick={() => setCustom([...custom, { treatment: "", instructions: "" }])}
        >
          <Plus className="h-4 w-4" aria-hidden />
          Add custom exercise
        </Button>
      </fieldset>

      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-advice`}>Advice</Label>
        <Textarea
          id={`${idPrefix}-advice`}
          placeholder="e.g. Icing after therapy"
          value={values.advice}
          onChange={(e) => set({ advice: e.target.value })}
          rows={3}
        />
        <SuggestionChips
          suggestions={ADVICE_SUGGESTIONS}
          value={values.advice}
          onChange={(advice) => set({ advice })}
          separator="\n"
          ariaLabel="Advice suggestions"
        />
      </div>
    </div>
  );
}
