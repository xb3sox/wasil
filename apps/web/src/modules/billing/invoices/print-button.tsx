"use client";

import { Button } from "@workspace/ui-web/button";
import { Icons } from "@workspace/ui-web/icons";

/** Opens the browser print dialog ("Save as PDF" is the PDF path for now). */
export const PrintButton = ({ label }: { label: string }) => (
  <Button type="button" onClick={() => window.print()}>
    <Icons.Download className="size-4" aria-hidden />
    <span>{label}</span>
  </Button>
);
