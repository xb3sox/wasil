"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";

import { authClient } from "~/lib/auth/client";

const ImpersonatingBar = dynamic(
  () => import("./impersonating-bar").then((mod) => mod.ImpersonatingBar),
  { ssr: false },
);

export const ImpersonatingBanner = () => {
  const session = authClient.useSession();
  const isImpersonating = !!session.data?.session.impersonatedBy;

  useEffect(() => {
    if (isImpersonating) {
      document.body.style.setProperty("--banner-height", "2.5rem");
      document.body.style.paddingTop = "2.5rem";
    } else {
      document.body.style.removeProperty("--banner-height");
      document.body.style.paddingTop = "0";
    }
  }, [isImpersonating]);

  return isImpersonating ? <ImpersonatingBar /> : null;
};
