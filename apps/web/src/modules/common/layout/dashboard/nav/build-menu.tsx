import { Icons } from "@workspace/ui-web/icons";

import { pathsConfig } from "~/config/paths";

import { getVisibleNav } from "./config";

import type { Item, Menu } from "../sidebar/types";
import type { NavEntry } from "./config";
import type { MemberRole } from "@workspace/auth";

const toItem = (
  entry: NavEntry,
  paths: ReturnType<typeof pathsConfig.dashboard.organization>,
): Item => {
  const Icon = Icons[entry.icon];

  return {
    title: entry.label,
    href: entry.href(paths),
    icon: <Icon />,
    exact: entry.exact,
    badge: entry.badge,
    menu: entry.children
      ? [{ items: entry.children.map((child) => toItem(child, paths)) }]
      : undefined,
  };
};

/** The sidebar menu for one workspace and role, from the single nav config. */
export const buildOrganizationMenu = ({
  slug,
  role,
}: {
  slug: string;
  role: MemberRole;
}): Menu => {
  const paths = pathsConfig.dashboard.organization(slug);
  const items = getVisibleNav(role).map((entry) => toItem(entry, paths));

  return [{ items }];
};
