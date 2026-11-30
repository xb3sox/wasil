"use client";

import {
  Streamdown,
  defaultRehypePlugins,
  defaultRemarkPlugins,
} from "streamdown";

import { cn } from "@workspace/ui";

import { remarkHtmlAsText, safeHref } from "./policy";

import type { ComponentProps } from "react";
import type { Components, StreamdownProps } from "streamdown";

type PluginList = NonNullable<StreamdownProps["rehypePlugins"]>;

// Streamdown's harden entry is `[plugin, options]`; reuse its plugin with our
// options instead of the permissive defaults (every prefix, data: images).
const [harden] = defaultRehypePlugins.harden as [PluginList[number], unknown];

// No `raw`: HTML is never parsed. `sanitize` stays as a second line.
// harden is a backstop only; the components below are the enforcement point.
const REHYPE_PLUGINS: PluginList = [
  defaultRehypePlugins.sanitize,
  [
    harden,
    {
      allowedLinkPrefixes: ["*"],
      allowedProtocols: ["tel:"],
      allowedImagePrefixes: [],
      allowDataImages: false,
      linkBlockPolicy: "text-only",
      imageBlockPolicy: "text-only",
    },
  ],
] as PluginList;

const REMARK_PLUGINS: PluginList = [
  ...Object.values(defaultRemarkPlugins),
  remarkHtmlAsText,
] as PluginList;

function SafeLink({
  href,
  children,
}: ComponentProps<"a"> & { node?: unknown }) {
  const url = safeHref(href);
  if (!url) return <span>{children}</span>;
  return (
    <a
      href={url}
      // Isolated so a URL or phone number keeps its order inside Arabic text.
      dir="auto"
      target="_blank"
      rel="noopener noreferrer nofollow"
      className="text-primary font-medium wrap-anywhere underline"
    >
      {children}
    </a>
  );
}

/** Images are never requested; the alt text stays as plain text. */
function NoImage({ alt }: ComponentProps<"img"> & { node?: unknown }) {
  return alt ? <span>{alt}</span> : null;
}

const COMPONENTS: Components = { a: SafeLink, img: NoImage };

/**
 * The only way to render untrusted markdown (model replies, knowledge
 * content, customer text) in the web app. Direction is resolved per block.
 */
export function SafeMarkdown({
  children,
  className,
}: {
  children: string;
  className?: string;
}) {
  return (
    <div dir="auto" className={cn("typeset typeset-chat", className)}>
      <Streamdown
        dir="auto"
        rehypePlugins={REHYPE_PLUGINS}
        remarkPlugins={REMARK_PLUGINS}
        components={COMPONENTS}
      >
        {children}
      </Streamdown>
    </div>
  );
}
