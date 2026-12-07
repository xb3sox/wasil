"use client";

import { useRouter, useSelectedLayoutSegment } from "next/navigation";
import { useId } from "react";

import { PageHeader } from "~/modules/common/layout/dashboard/page-header";
import { TurboLink } from "~/modules/common/turbo-link";

export interface SettingsSection {
  readonly id: string;
  readonly label: string;
  /** Shown under the section title. */
  readonly description?: string;
  /** Localized href. */
  readonly href: string;
  /** The route segment below `settings/` (null for the Workspace page). */
  readonly segment: string | null;
}

/**
 * The settings page header: the active section's title, then the one
 * settings sub-nav below it (links on desktop, a native select on phones).
 * Sections come from the nav config, already filtered by role on the server.
 */
export function SettingsNav({
  label,
  hint,
  sections,
}: {
  label: string;
  /** Read before the select: choosing a section opens it. */
  hint: string;
  sections: readonly SettingsSection[];
}) {
  const router = useRouter();
  const segment = useSelectedLayoutSegment();
  const selectId = useId();
  const hintId = useId();
  const active =
    sections.find((section) => section.segment === segment) ?? sections[0];

  return (
    <PageHeader
      className="w-full min-w-0"
      title={active?.label}
      description={active?.description}
    >
      <nav aria-label={label} className="w-full border-b">
        <ul className="-mb-px hidden gap-1 overflow-x-auto md:flex">
          {sections.map((section) => {
            const isActive = section.id === active?.id;
            return (
              <li key={section.id}>
                <TurboLink
                  href={section.href}
                  aria-current={isActive ? "page" : undefined}
                  className="text-muted-foreground hover:bg-muted hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground block rounded-t-md border-be-2 border-transparent px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors"
                >
                  {section.label}
                </TurboLink>
              </li>
            );
          })}
        </ul>

        <div className="pb-4 md:hidden">
          <label htmlFor={selectId} className="sr-only">
            {label}
          </label>
          <p id={hintId} className="sr-only">
            {hint}
          </p>
          <select
            id={selectId}
            aria-describedby={hintId}
            value={active?.href ?? ""}
            onChange={(event) => router.push(event.target.value)}
            className="border-input bg-background h-11 w-full rounded-md border px-3 text-base"
          >
            {sections.map((section) => (
              <option key={section.id} value={section.href}>
                {section.label}
              </option>
            ))}
          </select>
        </div>
      </nav>
    </PageHeader>
  );
}
