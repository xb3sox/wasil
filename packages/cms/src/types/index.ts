import type { CollectionType, ContentCollection } from "../collections";
import type { SortOrder } from "@workspace/shared/constants";

export const ContentStatus = {
  DRAFT: "draft",
  PUBLISHED: "published",
} as const;

export const ContentTag = {
  LEARNING: "learning",
  SKILLS: "skills",
  PROGRESS: "progress",
  PRODUCT: "product",
  DEVELOPMENT: "development",
  PROTOTYPE: "prototype",
  LAUNCH: "launch",
} as const;

/** Help-centre sections; ids kept from the old help centre. */
export const DocsCategory = {
  START: "start",
  CHANNELS: "channels",
  TEAM: "team",
  BILLING: "billing",
  SECURITY: "security",
  DEV: "dev",
} as const;

export type ContentStatus = (typeof ContentStatus)[keyof typeof ContentStatus];
export type ContentTag = (typeof ContentTag)[keyof typeof ContentTag];
export type DocsCategory = (typeof DocsCategory)[keyof typeof DocsCategory];

type ContentCollectionItem<T extends CollectionType> =
  ContentCollection[T][number];

export type GetContentItems = <T extends CollectionType>(args: {
  collection: T;
  status?: ContentStatus;
  tags?: ContentCollectionItem<T> extends { tags: ContentTag[] }
    ? ContentTag[]
    : never;
  locale?: string;
  sortBy?: keyof ContentCollectionItem<T>;
  sortOrder?: SortOrder;
}) => {
  count: number;
  items: ContentCollectionItem<T>[];
};

export type GetContentItemBySlug = <T extends CollectionType>(args: {
  collection: T;
  slug: string;
  status?: ContentStatus;
  locale?: string;
}) => ContentCollectionItem<T> | null;
