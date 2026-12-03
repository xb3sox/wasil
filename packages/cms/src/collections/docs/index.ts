import { defineCollection } from "@content-collections/core";
import { compileMDX } from "@content-collections/mdx";
import remarkGfm from "remark-gfm";
import * as z from "zod";

import { ContentStatus, DocsCategory } from "../../types";
import { getLastModifiedAt } from "../../utils";

const contentDirectory = "src/collections/docs/content";

/**
 * Help articles: `content/<id>/<locale>.mdx`. The folder name is the stable
 * article id (kept from the old help centre), so links survive title edits.
 */
export const docs = defineCollection({
  name: "docs",
  directory: contentDirectory,
  include: "**/*.mdx",
  schema: z.object({
    title: z.string(),
    description: z.string(),
    category: z.enum(DocsCategory),
    order: z.number().int().default(0),
    tags: z.array(z.string()).default([]),
    faq: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
    status: z.enum(ContentStatus),
    content: z.string(),
  }),
  transform: async (document, context) => {
    const mdx = await compileMDX(context, document, {
      remarkPlugins: [remarkGfm],
    });
    const lastModifiedAt = await context.cache(
      document._meta.filePath,
      (filePath) => getLastModifiedAt(filePath, contentDirectory),
    );

    return {
      ...document,
      mdx,
      lastModifiedAt,
      slug: document._meta.directory,
      locale: document._meta.fileName.split(".")[0],
    };
  },
});
