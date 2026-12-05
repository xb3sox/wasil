import { pathsConfig } from "~/config/paths";

import type { E2eWorkspace } from "./helpers/workspace";

/**
 * The route matrix for the accessibility and RTL checks (#96): every public
 * and dashboard route x {ar, en} x {light, dark} x {375, 1440}.
 */

export const MATRIX_LOCALES = [
  { locale: "ar", dir: "rtl" },
  { locale: "en", dir: "ltr" },
] as const;

export const MATRIX_THEMES = ["light", "dark"] as const;

export const MATRIX_VIEWPORTS = [
  { name: "375", width: 375, height: 812 },
  { name: "1440", width: 1440, height: 900 },
] as const;

export type MatrixTheme = (typeof MATRIX_THEMES)[number];

export interface MatrixRoute {
  /** Short, file-safe label for the screenshot name. */
  name: string;
  /** Path without the locale prefix. */
  path: string;
}

/** Signed-out pages: marketing, legal and auth. */
export const publicRoutes: readonly MatrixRoute[] = [
  { name: "home", path: pathsConfig.index },
  { name: "pricing", path: pathsConfig.marketing.pricing },
  { name: "contact", path: pathsConfig.marketing.contact },
  { name: "blog", path: pathsConfig.marketing.blog.index },
  { name: "docs", path: pathsConfig.marketing.docs.index },
  ...[
    "privacy-policy",
    "terms-and-conditions",
    "cookie-policy",
    "refund-policy",
    "data-processing-agreement",
  ].map((slug) => ({
    name: `legal-${slug}`,
    path: pathsConfig.marketing.legal(slug),
  })),
  { name: "login", path: pathsConfig.auth.login },
  { name: "register", path: pathsConfig.auth.register },
  { name: "forgot-password", path: pathsConfig.auth.forgotPassword },
  { name: "auth-error", path: pathsConfig.auth.error },
];

/** Signed-in pages for the user and one workspace with one agent. */
export const dashboardRoutes = ({
  agentId,
  routes,
}: Pick<E2eWorkspace, "agentId" | "routes">): readonly MatrixRoute[] => [
  { name: "user-home", path: pathsConfig.dashboard.user.index },
  { name: "user-settings", path: pathsConfig.dashboard.user.settings.index },
  {
    name: "user-security",
    path: pathsConfig.dashboard.user.settings.security,
  },
  { name: "user-billing", path: pathsConfig.dashboard.user.settings.billing },
  { name: "workspace-home", path: routes.index },
  { name: "analytics", path: routes.analytics },
  { name: "inbox", path: routes.inbox.index },
  { name: "agents", path: routes.agents.index },
  { name: "agent-new", path: routes.agents.new },
  { name: "agent", path: routes.agents.detail(agentId) },
  { name: "agent-knowledge", path: routes.agents.knowledge(agentId) },
  { name: "agent-playground", path: routes.agents.playground(agentId) },
  { name: "agent-deploy", path: routes.agents.deploy(agentId) },
  { name: "agent-channels", path: routes.agents.channels(agentId) },
  { name: "leads", path: routes.leads },
  { name: "appointments", path: routes.appointments },
  { name: "settings", path: routes.settings.index },
  { name: "settings-billing", path: routes.settings.billing },
  { name: "settings-channels", path: routes.channels },
  { name: "settings-team", path: routes.members },
];
