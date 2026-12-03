import { zValidator } from "@hono/zod-validator";
import { createMiddleware } from "hono/factory";

import {
  getAllRolesAtOrAbove,
  hasAdminPermission,
  isVerifiedUser,
} from "@workspace/auth";
import { MemberRole } from "@workspace/auth";
import { auth } from "@workspace/auth/server";
import { getValidationLocale } from "@workspace/i18n";
import { getLocaleFromRequest } from "@workspace/i18n/server";
import { HttpStatusCode, NodeEnv } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import { env } from "./env";

import type { Permissions, User } from "@workspace/auth";
import type { ValidationTargets } from "hono";
import type { $ZodRawIssue, $ZodType } from "zod/v4/core";

/**
 * Reusable middleware that enforces users are logged in before running the
 * procedure
 */
export const enforceAuth = createMiddleware<{
  Variables: {
    user: User;
  };
}>(async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  const user = session?.user ?? null;

  if (!user) {
    throw new HttpException(HttpStatusCode.UNAUTHORIZED, {
      code: "error.unauthorized",
    });
  }

  c.set("user", user);
  await next();
});

/**
 * Reads the session bypassing Better Auth's cookie cache (#270): the cached
 * session cookie can be up to 5 minutes stale, so a user who just lost email
 * verification or a role would keep passing gates that trust it. Returns
 * null when there is no session (or it vanished — revoked — between the
 * cached read and this one).
 */
async function getFreshUser(headers: Headers): Promise<User | null> {
  const session = await auth.api.getSession({
    headers,
    query: { disableCookieCache: true },
  });
  return session?.user ?? null;
}

/**
 * Sensitive gates must not trust the cached session cookie (#270). Re-read
 * the user fresh from the database; the caller refreshes `c.var.user` with
 * it so the handlers behind the gate see the same truth. Falls back to the
 * middleware-injected user only when the request carries no cookie at all
 * (direct unit-test use without `enforceAuth`; every real route composes
 * `enforceAuth` first, and a request that passed it always has a session
 * cookie).
 */
async function freshUserFor(c: { var: { user: User }; req: { raw: Request } }) {
  const hasCookie = c.req.raw.headers.has("cookie");
  const fresh = await getFreshUser(c.req.raw.headers);
  if (fresh) return fresh;
  // A request that carried a session cookie but has no fresh session is
  // gone (revoked mid-flight): reject rather than fall back to the stale
  // snapshot.
  if (hasCookie) return null;
  return c.var.user;
}

/**
 * Blocks anonymous and unverified-email users. Use after `enforceAuth` on
 * endpoints that spend AI/embedding budget or create tenant resources.
 * The verification is re-read from the database (#270): a cached session
 * cookie must never keep an unverified user in.
 */
export const enforceVerifiedUser = createMiddleware<{
  Variables: {
    user: User;
  };
}>(async (c, next) => {
  const user = await freshUserFor(c);

  if (!user) {
    throw new HttpException(HttpStatusCode.UNAUTHORIZED, {
      code: "error.unauthorized",
    });
  }

  // The handlers behind the gate see the same fresh truth the gate saw.
  c.set("user", user);

  if (!isVerifiedUser(user)) {
    throw new HttpException(HttpStatusCode.FORBIDDEN, {
      code: "error.forbidden",
    });
  }

  await next();
});

/**
 * Same as `enforceVerifiedUser`, but lets safe (read-only) methods through so
 * existing members keep read access; reads stay protected by membership checks.
 */
export const enforceVerifiedUserOnWrites = createMiddleware<{
  Variables: {
    user: User;
  };
}>(async (c, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
    await next();
    return;
  }
  await enforceVerifiedUser(c, next);
});

/**
 * Reusable middleware that enforces that the authenticated user
 * has global admin permissions. The role is re-read from the database
 * (#270): a cached session cookie must never keep a demoted admin in.
 */
export const enforceAdmin = createMiddleware<{
  Variables: {
    user: User;
  };
}>(async (c, next) => {
  const user = await freshUserFor(c);

  if (!user) {
    throw new HttpException(HttpStatusCode.UNAUTHORIZED, {
      code: "error.unauthorized",
    });
  }

  // The handlers behind the gate see the same fresh truth the gate saw.
  c.set("user", user);

  if (!hasAdminPermission(user)) {
    throw new HttpException(HttpStatusCode.FORBIDDEN, {
      code: "error.forbidden",
    });
  }

  await next();
});

/**
 * Reusable middleware that enforces that the authenticated user
 * has the specified permissions in the user scope
 */
export const enforceUserPermission = ({
  permissions,
}: {
  permissions: Permissions;
}) =>
  createMiddleware<{ Variables: { user: User } }>(async (c, next) => {
    const hasPermission = await auth.api.hasPermission({
      body: {
        permissions,
      },
      headers: c.req.raw.headers,
    });

    if (!hasPermission.success) {
      throw new HttpException(HttpStatusCode.FORBIDDEN, {
        code: "error.forbidden",
      });
    }

    await next();
  });

/**
 * Middleware to enforce that the authenticated user has the required permissions
 * for a given organization before allowing access to the route handler.
 */
export const enforceOrganizationPermission = ({
  organizationId,
  permissions,
}: {
  organizationId?: string;
  permissions: Permissions;
}) =>
  createMiddleware<{
    Variables: {
      user: User;
    };
  }>(async (c, next) => {
    try {
      const hasPermission = await auth.api.hasPermission({
        body: {
          organizationId,
          permissions,
        },
        headers: c.req.raw.headers,
      });

      if (!hasPermission.success) {
        throw new HttpException(HttpStatusCode.FORBIDDEN, {
          code: "error.forbidden",
        });
      }
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(HttpStatusCode.FORBIDDEN, {
        code: "error.forbidden",
      });
    }

    await next();
  });

/**
 * Middleware to enforce that the authenticated user is at least a member
 * of the given organization before allowing access to the route handler.
 */
export const enforceMembership = ({
  organizationId,
  role = MemberRole.MEMBER,
}: {
  organizationId: string;
  role?: MemberRole;
}) =>
  createMiddleware<{
    Variables: {
      user: User;
    };
  }>(async (c, next) => {
    const user = c.var.user;
    try {
      const { members } = await auth.api.listMembers({
        query: {
          organizationId,
          filterField: "userId",
          filterValue: user.id,
          filterOperator: "eq",
        },
        headers: c.req.raw.headers,
      });

      const member = members.find((member) => member.userId === user.id);

      if (!member || !getAllRolesAtOrAbove(role).includes(member.role)) {
        throw new HttpException(HttpStatusCode.FORBIDDEN, {
          code: "error.forbidden",
        });
      }
    } catch {
      throw new HttpException(HttpStatusCode.FORBIDDEN, {
        code: "error.forbidden",
      });
    }

    await next();
  });

/**
 * Middleware for adding an articifial delay in development.
 *
 * You can remove this if you don't like it, but it can help catch unwanted waterfalls by simulating
 * network latency that would occur in production but not in local development.
 */
export const delay = createMiddleware(async (_, next) => {
  if (env.NODE_ENV === NodeEnv.DEVELOPMENT) {
    // artificial delay in dev 100-500ms
    const waitMs = Math.floor(Math.random() * 400) + 100;
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }

  await next();
});

/**
 * Middleware for setting the language based on the cookie and accept-language header.
 */
export const localize = createMiddleware<{
  Variables: {
    locale: string;
  };
}>(async (c, next) => {
  const locale = getLocaleFromRequest(c.req.raw);
  c.set("locale", locale);
  await next();
});

/**
 * Middleware for validating the request input using Zod.
 */
export const validate = <
  T extends $ZodType,
  Target extends keyof ValidationTargets,
>(
  target: Target,
  schema: T,
) =>
  zValidator(target, schema, (result, c) => {
    if (!result.success) {
      const error = result.error.issues[0];

      if (!error) {
        throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY);
      }

      const locale =
        "locale" in c.var && typeof c.var.locale === "string"
          ? c.var.locale
          : getLocaleFromRequest(c.req.raw);
      const mapped = getValidationLocale(locale)().localeError(
        error as $ZodRawIssue,
      );
      const message =
        (typeof mapped === "string" ? mapped : mapped?.message) ??
        error.message;

      throw new HttpException(HttpStatusCode.UNPROCESSABLE_ENTITY, {
        code: error.code,
        message,
      });
    }
  });
