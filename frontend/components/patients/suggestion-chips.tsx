"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Tappable suggestion chips ("little little box") so common physiotherapy
 * wording can be added with a tap instead of typing.
 *
 * Tapping a chip appends its text to the field (comma- or newline-separated);
 * tapping a chip that is already in the field removes it again. The field
 * stays a normal editable input/textarea — manual typing always works.
 */

function normalize(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Split a field value into its separator-delimited parts. */
function parts(value: string, separator: string): string[] {
  return value
    .split(separator === "\n" ? /\n+/ : /,/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export function suggestionPresent(value: string, suggestion: string, separator = ", "): boolean {
  const target = normalize(suggestion);
  if (parts(value, separator).some((p) => normalize(p) === target)) return true;
  // Also catch the suggestion inside a longer manually-typed phrase.
  return normalize(value).includes(target);
}

/**
 * Toggle a suggestion in a field value.
 * - Present as its own part -> removed (other parts kept, rejoined).
 * - Present only inside a longer phrase -> left untouched (no duplicates).
 * - Absent -> appended. With `exclusive`, other suggestions from the same
 *   group are removed first (e.g. durations: "8 min" replaces "5 min").
 */
export function toggleSuggestion(
  value: string,
  suggestion: string,
  {
    separator = ", ",
    exclusive = false,
    group = [],
  }: { separator?: string; exclusive?: boolean; group?: readonly string[] } = {}
): string {
  const target = normalize(suggestion);
  const current = parts(value, separator);
  const isOwnPart = current.some((p) => normalize(p) === target);

  if (isOwnPart) {
    return current.filter((p) => normalize(p) !== target).join(separator);
  }
  if (suggestionPresent(value, suggestion, separator)) return value;

  const kept = exclusive
    ? current.filter((p) => !group.some((g) => normalize(g) === normalize(p)))
    : current;
  return [...kept, suggestion].join(separator);
}

export function SuggestionChip({
  label,
  selected,
  onClick,
}: {
  label: string;
  selected?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-[36px] items-center gap-1 rounded-full border px-3 py-1.5 text-[13px] font-medium leading-tight transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        "active:scale-[0.98]",
        selected
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-card text-foreground hover:bg-accent hover:text-accent-foreground"
      )}
    >
      {selected && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />}
      {label}
    </button>
  );
}

export function SuggestionChips({
  suggestions,
  value,
  onChange,
  separator = ", ",
  exclusive = false,
  className,
  ariaLabel,
}: {
  suggestions: readonly string[];
  value: string;
  onChange: (next: string) => void;
  separator?: string;
  /** Selecting one chip replaces any other chip from this group. */
  exclusive?: boolean;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)} role="group" aria-label={ariaLabel}>
      {suggestions.map((suggestion) => (
        <SuggestionChip
          key={suggestion}
          label={suggestion}
          selected={suggestionPresent(value, suggestion, separator)}
          onClick={() =>
            onChange(toggleSuggestion(value, suggestion, { separator, exclusive, group: suggestions }))
          }
        />
      ))}
    </div>
  );
}
