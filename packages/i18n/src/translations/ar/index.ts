export const ar = {
  common: async () => {
    await import("dayjs/locale/ar");
    return import("./common.json");
  },
  auth: () => import("./auth.json"),
  billing: () => import("./billing.json"),
  marketing: () => import("./marketing.json"),
  organization: () => import("./organization.json"),
  admin: () => import("./admin.json"),
  dashboard: () => import("./dashboard.json"),
} as const;
