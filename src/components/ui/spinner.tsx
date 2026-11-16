import { cn } from "@/lib/utils"
import { Loader2Icon } from "lucide-react"

function Spinner({
  label,
  className,
  ...props
}: React.ComponentProps<"svg"> & { label?: string }) {
  return (
    <Loader2Icon
      data-slot="spinner"
      /* Decorative by default (aria-hidden): the ~30 inline usages sit inside
         labeled buttons where role="status" + hardcoded English "Loading"
         leaked the wrong language to AT (QA-04). Standalone spinners pass a
         localized `label` and get role="status" + aria-label. Preset
         radix-nova shipped a hardcoded aria-label="Loading" — reverted to the
         project contract. */
      role={label ? "status" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("size-4 animate-spin", className)}
      {...props}
    />
  )
}

export { Spinner }
