import { Icons } from "@workspace/ui-web/icons";

import { pathsConfig } from "~/config/paths";

import { getVisibleNav } from "./config";

import type { Item, Menu } from "../sidebar/types";
import type { NavEntry, NavId } from "./config";
import type { MemberRole } from "@workspace/auth";

type Badges = Partial<Record<NavId, React.ReactNode>>;

const toItem = (
  entry: NavEntry,
  paths: ReturnType<typeof pathsConfig.dashboard.organization>,
  badges: Badges,
): Item => {
  const Icon = Icons[entry.icon];

  return {
    title: entry.label,
    href: entry.href(paths),
    icon: <Icon />,
    exact: entry.exact,
    badge: badges[entry.id],
    menu: entry.children
      ? [{ items: entry.children.map((child) => toItem(child, paths, badges)) }]
      : undefined,
  };
};

/**
 * The sidebar menu for one workspace and role, from the single nav config.
 * `badges` puts a live count (a client component) on an entry.
 */
export const buildOrganizationMenu = ({
  slug,
  role,
  badges = {},
}: {
  slug: string;
  role: MemberRole;
  badges?: Badges;
}): Menu => {
  const paths = pathsConfig.dashboard.organization(slug);
  const items = getVisibleNav(role).map((entry) =>
    toItem(entry, paths, badges),
  );

  return [{ items }];
};
