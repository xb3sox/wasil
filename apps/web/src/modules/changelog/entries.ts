import { CollectionType, ContentStatus, getContentItems } from "@workspace/cms";
import { SortOrder } from "@workspace/shared/constants";

/** Published changelog entries in a language, newest first. */
export const getChangelogEntries = (locale: string) =>
  getContentItems({
    collection: CollectionType.CHANGELOG,
    status: ContentStatus.PUBLISHED,
    sortBy: "publishedAt",
    sortOrder: SortOrder.DESCENDING,
    locale,
  }).items;

/** ISO date of the newest published entry in any language, for the unread dot. */
export const getLatestChangelogAt = () => {
  const { items } = getContentItems({
    collection: CollectionType.CHANGELOG,
    status: ContentStatus.PUBLISHED,
  });
  const latest = Math.max(...items.map((item) => item.publishedAt.getTime()));

  return Number.isFinite(latest) ? new Date(latest).toISOString() : null;
};
