"use client";
// ── inline lead creation mini-form (details pane) ─────────────────────────────

import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { UserPlus } from "lucide-react";
import { Spinner } from "@/components/shared/ui-bits";

// Loose international phone check for the inline lead form — rejects obviously
// broken input without blocking exotic formats. WAVE-D: the digit-count gate
// (8–15 after stripping non-digits) is enforced alongside the character-class
// regex so all-dash/space runs ("---", "  —  ") no longer pass. Shared regex
// lives HERE only — leads/leads-shared.ts is owned by another task.
const PHONE_RE = /^\+?[0-9\s-]{1,20}$/;
const phoneDigitCount = (v: string) => v.replace(/\D/g, "").length;

export function LeadCreateInline({
  onCreate,
  pending,
}: {
  onCreate: (v: { name: string; phone: string; interest: string }) => Promise<unknown>;
  pending: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [phoneTouched, setPhoneTouched] = React.useState(false);
  const [interest, setInterest] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const nameRef = React.useRef<HTMLInputElement>(null);

  // WAVE-D: focus the name field when the collapsible opens (rAF waits one
  // frame so the content is mounted and measurable before focus lands).
  React.useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => nameRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [open]);

  // Optional field — an empty value passes; a non-empty value must look like a
  // phone number (loose intl check + 8–15 digit body). Error surfaces on blur
  // or submit attempt and clears live once the value becomes valid.
  const phoneValid =
    !phone.trim() ||
    (PHONE_RE.test(phone.trim()) && phoneDigitCount(phone.trim()) >= 8 && phoneDigitCount(phone.trim()) <= 15);
  const phoneError = phoneTouched && !phoneValid;

  const reset = () => {
    setName("");
    setPhone("");
    setPhoneTouched(false);
    setInterest("");
  };

  const submit = async () => {
    if (!name.trim() || pending || submitting) return;
    setPhoneTouched(true);
    if (!phoneValid) return; // inline error — fix locally before the API round-trip
    setSubmitting(true);
    try {
      await onCreate({ name: name.trim(), phone: phone.trim(), interest: interest.trim() });
      // Reset + close ONLY on success — on failure the typed values survive so
      // the user can fix and retry instead of retyping everything from scratch.
      reset();
      setOpen(false);
    } catch {
      /* parent already toasted the error */
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <p className="mb-2 text-sm text-muted-foreground">{t("inbox.leadNone")}</p>
      <CollapsibleTrigger asChild>
        <Button size="sm" variant="outline">
          <UserPlus aria-hidden />
          {t("inbox.leadCreate")}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        {/* Form so Enter in any field submits — the plain button ignored it. */}
        <form className="mt-3 flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <div className="flex flex-col gap-1">
            <Label htmlFor="lead-name" className="text-xs">
              {t("common.name")}
            </Label>
            <Input
              id="lead-name"
              ref={nameRef}
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              className="min-h-11 text-sm sm:min-h-9"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="lead-phone" className="text-xs">
              {t("common.phone")}
            </Label>
            <Input
              id="lead-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              onBlur={() => setPhoneTouched(true)}
              dir="ltr"
              inputMode="tel"
              autoComplete="tel"
              className="min-h-11 text-sm sm:min-h-9"
              aria-invalid={phoneError || undefined}
              aria-describedby={phoneError ? "lead-phone-error" : undefined}
            />
            {phoneError ? (
              <p id="lead-phone-error" className="text-xs text-destructive" role="alert">
                {t("inboxfix.phoneInvalid")}
              </p>
            ) : null}
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="lead-interest" className="text-xs">
              {t("inbox.leadInterest")}
            </Label>
            <Input
              id="lead-interest"
              value={interest}
              onChange={(e) => setInterest(e.target.value)}
              className="min-h-11 text-sm sm:min-h-9"
            />
          </div>
          <div className="flex items-center gap-2">
            <Button type="submit" size="sm" className="min-h-11 flex-1 sm:min-h-9" disabled={!name.trim() || pending || submitting}>
              {(pending || submitting) && <Spinner className="size-4" />}
              {t("common.create")}
            </Button>
            {/* WAVE-D: Cancel resets the draft and collapses — a real escape
                hatch for an opened-by-mistake form. */}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="min-h-11 sm:min-h-9"
              onClick={() => {
                reset();
                setOpen(false);
              }}
            >
              {t("common.cancel")}
            </Button>
          </div>
        </form>
      </CollapsibleContent>
    </Collapsible>
  );
}
