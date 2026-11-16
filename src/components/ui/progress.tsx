"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Progress as ProgressPrimitive } from "radix-ui"

function Progress({
  className,
  value,
  indicatorClassName,
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root> & {
  /** Override the fill color (e.g. tone-based usage meters). Track via `className`. */
  indicatorClassName?: string;
}) {
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      className={cn(
        "bg-primary/20 relative flex h-2 w-full overflow-hidden rounded-full",
        className
      )}
      {...props}
    >
      {/* Width-based fill anchored to the inline-start edge — direction-safe
          in RTL without translateX tricks. Preset radix-nova's stock fill uses
          translateX(-N%), which slides the bar the wrong way in RTL — the
          project RTL law wins (logical utilities, no physical-direction
          tricks), so the width-based fill is restored on the nova base. */}
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className={cn("bg-primary h-full transition-all", indicatorClassName)}
        style={{ width: `${value ?? 0}%` }}
      />
    </ProgressPrimitive.Root>
  )
}

export { Progress }
