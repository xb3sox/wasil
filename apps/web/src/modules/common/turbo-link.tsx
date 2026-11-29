"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";

import { config, getPathname, isLocaleSupported } from "@workspace/i18n";

import type { LinkProps } from "next/link";
import type { AnchorHTMLAttributes } from "react";

type TurboLinkProps = LinkProps &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof LinkProps> & {
    children?: React.ReactNode;
  };

export const TurboLink = (props: TurboLinkProps) => {
  const router = useRouter();
  const { locale } = useParams<{ locale?: string }>();
  const rawHref = typeof props.href === "string" ? props.href : props.href.href;
  // Keep internal links inside the page's own locale; an unprefixed href would
  // resolve through the (shared) cookie and can land on another tab's locale.
  const strHref =
    rawHref?.startsWith("/") &&
    !rawHref.startsWith("//") &&
    !rawHref.startsWith("/api") &&
    locale &&
    isLocaleSupported(locale) &&
    !config.locales.some(
      (l) => rawHref === `/${l}` || rawHref.startsWith(`/${l}/`),
    )
      ? getPathname({ locale, path: rawHref })
      : rawHref;

  const conditionalPrefetch = () => {
    if (strHref) {
      router.prefetch(strHref);
    }
  };

  return (
    <Link
      {...props}
      href={
        typeof props.href === "string" ? (strHref ?? props.href) : props.href
      }
      prefetch={false}
      onMouseEnter={(e) => {
        conditionalPrefetch();
        return props.onMouseEnter?.(e);
      }}
      onPointerEnter={(e) => {
        conditionalPrefetch();
        return props.onPointerEnter?.(e);
      }}
      onTouchStart={(e) => {
        conditionalPrefetch();
        return props.onTouchStart?.(e);
      }}
      onFocus={(e) => {
        conditionalPrefetch();
        return props.onFocus?.(e);
      }}
    />
  );
};
