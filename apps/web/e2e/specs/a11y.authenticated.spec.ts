import { test } from "@playwright/test";

import { checkRoute, pinTheme } from "../helpers/a11y";
import { withWorkspace } from "../helpers/workspace";
import {
  dashboardRoutes,
  MATRIX_LOCALES,
  MATRIX_THEMES,
  MATRIX_VIEWPORTS,
} from "../routes";

// Route matrix (#96): every dashboard route x locale x theme x viewport, with
// no horizontal overflow and a screenshot per page in the report. Focus traps
// of the dashboard sheet and command palette: shell.authenticated.spec.ts.

for (const { locale, dir } of MATRIX_LOCALES) {
  for (const theme of MATRIX_THEMES) {
    for (const viewport of MATRIX_VIEWPORTS) {
      test.describe(`${locale} ${theme} ${viewport.name}px`, () => {
        test.use({
          viewport: { width: viewport.width, height: viewport.height },
        });

        test("dashboard routes fit the viewport", async ({
          page,
        }, testInfo) => {
          await pinTheme(page, theme);
          await withWorkspace(page, "a11y", async (workspace) => {
            const routes = dashboardRoutes(workspace);
            test.setTimeout(routes.length * 20_000);
            for (const route of routes) {
              await test.step(route.name, () =>
                checkRoute(page, testInfo, {
                  locale,
                  dir,
                  theme,
                  viewport: viewport.name,
                  route,
                }),
              );
            }
          });
        });
      });
    }
  }
}
