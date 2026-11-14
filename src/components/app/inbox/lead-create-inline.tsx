"use client";
// ── inline lead creation mini-form (details pane) ─────────────────────────────

import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { UserPlus } from "lucide-react";

// Loose international phone check for the inline lead form — rejects obviously
// broken input (too short / contains letters) without blocking exotic formats.
const PHONE_RE = /^\+?[0-9\s-]{8,20}$/;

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

  // Optional field — an empty value passes; a non-empty value must look like a
  // phone number (loose intl check). Error surfaces on blur or submit attempt
  // and clears live once the value becomes valid.
  const phoneValid = !phone.trim() || PHONE_RE.test(phone.trim());
  const phoneError = phoneTouched && !phoneValid;

  const submit = async () => {
    if (!name.trim() || pending || submitting) return;
    setPhoneTouched(true);
    if (!phoneValid) return; // inline error — fix locally before the API round-trip
    setSubmitting(true);
    try {
      await onCreate({ name: name.trim(), phone: phone.trim(), interest: interest.trim() });
      // Reset + close ONLY on success — on failure the typed values survive so
      // the user can fix and retry instead of retyping everything from scratch.
      setName("");
      setPhone("");
      setPhoneTouched(false);
      setInterest("");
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
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-8 text-sm"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="lead-phone" className="text-xs">
              {t("common.phone")}
            </Label>
            <Input
              id="lead-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              onBlur={() => setPhoneTouched(true)}
              dir="ltr"
              inputMode="tel"
              className="h-8 text-sm"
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
              className="h-8 text-sm"
            />
          </div>
          <Button type="submit" size="sm" className="w-full" disabled={!name.trim() || pending || submitting}>
            {t("common.create")}
          </Button>
        </form>
      </CollapsibleContent>
    </Collapsible>
  );
}
