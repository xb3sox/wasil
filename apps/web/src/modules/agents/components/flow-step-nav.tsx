import { cn } from "@workspace/ui";

import type { FlowStep } from "../lib/create-flow";

/**
 * The wizard's step list. Steps after the first need an agent; while the
 * current step is `busy` (it must not be left yet) every other step is shown
 * but disabled. Pure: all text comes in as props.
 */
export function FlowStepNav({
  label,
  steps,
  current,
  hasAgent,
  busy,
  goToLabel,
  numberLabel,
  onGoTo,
}: {
  label: string;
  steps: readonly { id: FlowStep; label: string }[];
  current: FlowStep;
  hasAgent: boolean;
  busy: boolean;
  /** Screen-reader prefix of a step link, e.g. "Go to step 2:". */
  goToLabel: (index: number) => string;
  /** Screen-reader prefix of a step that is not a link, e.g. "Step 2:". */
  numberLabel: (index: number) => string;
  onGoTo: (step: FlowStep) => void;
}) {
  return (
    <nav aria-label={label}>
      <ol className="flex gap-2">
        {steps.map((step, index) => {
          const isCurrent = step.id === current;
          const reachable = !isCurrent && (step.id === "start" || hasAgent);
          const content = (
            <>
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium tabular-nums",
                  isCurrent &&
                    "border-primary bg-primary text-primary-foreground",
                )}
              >
                {index + 1}
              </span>
              {/* On phones only the current step shows its name, so it has
                  room; the others keep it for screen readers. */}
              <span className={cn("truncate", !isCurrent && "max-sm:sr-only")}>
                {step.label}
              </span>
            </>
          );
          return (
            <li
              key={step.id}
              aria-current={isCurrent ? "step" : undefined}
              className={cn(
                "flex min-w-0 flex-1 items-center gap-2 border-t-2 pt-2 text-sm",
                isCurrent && "max-sm:flex-[3]",
                isCurrent
                  ? "border-primary font-medium"
                  : "text-muted-foreground border-border",
              )}
            >
              {reachable ? (
                <button
                  type="button"
                  disabled={busy}
                  className="hover:text-foreground focus-visible:ring-ring flex min-w-0 items-center gap-2 rounded-sm outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-50"
                  onClick={() => {
                    if (!busy) onGoTo(step.id);
                  }}
                >
                  <span className="sr-only">{goToLabel(index + 1)}</span>
                  {content}
                </button>
              ) : (
                <span className="flex min-w-0 items-center gap-2">
                  <span className="sr-only">{numberLabel(index + 1)}</span>
                  {content}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
