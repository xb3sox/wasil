import { Hono } from "hono";
import * as z from "zod";

import { and, desc, eq } from "@workspace/db";
import {
  agent,
  agentRelease,
  agentVersion,
  allowedDomain,
  auditEvent,
} from "@workspace/db/schema";
import { db } from "@workspace/db/server";
import { HttpStatusCode } from "@workspace/shared/constants";
import { generateId, HttpException } from "@workspace/shared/utils";

import {
  enforceAuth,
  enforceMembership,
  enforceOrganizationPermission,
  validate,
} from "../../middleware";
import { DEFAULT_REFUSAL_PHRASE } from "../chat/refusal-guard";
import { chatRouter } from "../chat/router";
import { assertAgentInWorkspace } from "../chat/service";
import { knowledgeRouter } from "../knowledge/router";

const createAgentSchema = z.object({
  name: z.string().trim().min(1).max(100),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be lowercase kebab-case"),
  description: z.string().trim().max(500).optional(),
  systemPrompt: z.string().trim().min(1).max(10_000).optional(),
  refusalPhrase: z.string().trim().min(1).max(500).optional(),
});

const agentBrandingSchema = z.object({
  primaryColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Must be a 6-digit hex color")
    .optional(),
  avatarUrl: z
    .string()
    .url()
    .refine((val) => /^https?:\/\//i.test(val), {
      message: "Avatar URL must use http or https",
    })
    .optional(),
  position: z.enum(["bottom-right", "bottom-left"]).optional(),
  showPoweredBy: z.boolean().optional(),
});

const updateAgentSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(500).optional(),
  systemPrompt: z.string().trim().min(1).max(10_000).optional(),
  modelName: z.string().trim().min(1).max(100).optional(),
  temperature: z.number().min(0).max(2).optional(),
  refusalPhrase: z.string().trim().min(1).max(500).optional(),
  branding: agentBrandingSchema.optional(),
  suggestedPrompts: z
    .array(z.string().trim().min(1).max(160))
    .max(6)
    .optional(),
});

const addAllowedDomainSchema = z.object({
  domain: z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(253)
    .regex(
      /^(localhost(:[0-9]{1,5})?|(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(:[0-9]{1,5})?)$/,
      "Must be a valid domain (e.g. app.example.com or *.example.com)",
    ),
});

const publishReleaseSchema = z.object({
  changelog: z.string().trim().max(500).optional(),
});

export const agentsRouter = new Hono()
  .use(enforceAuth)
  .get(
    "/",
    (c, next) =>
      enforceMembership({
        organizationId: c.req.param("id") ?? "",
      })(c, next),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agents = await db
        .select()
        .from(agent)
        .where(eq(agent.workspaceId, workspaceId))
        .orderBy(desc(agent.createdAt));

      return c.json({ agents });
    },
  )
  .post(
    "/",
    (c, next) =>
      enforceOrganizationPermission({
        organizationId: c.req.param("id"),
        permissions: { agent: ["create"] },
      })(c, next),
    validate("json", createAgentSchema),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const userId = c.var.user.id;
      const body = c.req.valid("json");

      const [existing] = await db
        .select({ id: agent.id })
        .from(agent)
        .where(
          and(eq(agent.workspaceId, workspaceId), eq(agent.slug, body.slug)),
        )
        .limit(1);

      if (existing) {
        throw new HttpException(HttpStatusCode.CONFLICT, {
          code: "agent.slug_conflict",
          message: "An agent with this slug already exists in this workspace",
        });
      }

      const agentId = generateId();
      const { created, v1 } = await db.transaction(async (tx) => {
        const [createdAgent] = await tx
          .insert(agent)
          .values({
            id: agentId,
            workspaceId,
            name: body.name,
            slug: body.slug,
            description: body.description,
            status: "draft",
          })
          .returning();

        const [firstVersion] = await tx
          .insert(agentVersion)
          .values({
            agentId,
            versionNumber: 1,
            systemPrompt:
              body.systemPrompt ??
              "You are a helpful customer support assistant. Answer strictly from verified sources.",
            refusalPhrase: body.refusalPhrase ?? DEFAULT_REFUSAL_PHRASE,
            createdBy: userId,
          })
          .returning();

        return { created: createdAgent, v1: firstVersion };
      });

      return c.json({ agent: created, version: v1 }, 201);
    },
  )
  .get(
    "/:agentId",
    (c, next) =>
      enforceMembership({
        organizationId: c.req.param("id") ?? "",
      })(c, next),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";

      const [found] = await db
        .select()
        .from(agent)
        .where(and(eq(agent.id, agentId), eq(agent.workspaceId, workspaceId)))
        .limit(1);

      if (!found) {
        throw new HttpException(HttpStatusCode.NOT_FOUND, {
          code: "error.not_found",
          message: "Agent not found",
        });
      }

      const versions = await db
        .select()
        .from(agentVersion)
        .where(eq(agentVersion.agentId, found.id))
        .orderBy(desc(agentVersion.versionNumber));

      const releases = await db
        .select()
        .from(agentRelease)
        .where(eq(agentRelease.agentId, found.id))
        .orderBy(desc(agentRelease.publishedAt));

      return c.json({
        agent: found,
        latestVersion: versions[0] ?? null,
        releases,
      });
    },
  )
  .patch(
    "/:agentId",
    (c, next) =>
      enforceOrganizationPermission({
        organizationId: c.req.param("id"),
        permissions: { agent: ["update"] },
      })(c, next),
    validate("json", updateAgentSchema),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";
      const userId = c.var.user.id;
      const body = c.req.valid("json");

      const found = await assertAgentInWorkspace(workspaceId, agentId);

      const { updated, newVersion } = await db.transaction(async (tx) => {
        const [updatedAgent] = await tx
          .update(agent)
          .set({
            name: body.name ?? found.name,
            description:
              body.description !== undefined
                ? body.description
                : found.description,
            branding:
              body.branding !== undefined
                ? { ...found.branding, ...body.branding }
                : found.branding,
            suggestedPrompts:
              body.suggestedPrompts !== undefined
                ? body.suggestedPrompts
                : found.suggestedPrompts,
          })
          .where(eq(agent.id, found.id))
          .returning();

        let createdVersion = null;
        if (
          body.systemPrompt !== undefined ||
          body.modelName !== undefined ||
          body.temperature !== undefined ||
          body.refusalPhrase !== undefined
        ) {
          const [latest] = await tx
            .select()
            .from(agentVersion)
            .where(eq(agentVersion.agentId, found.id))
            .orderBy(desc(agentVersion.versionNumber))
            .limit(1);

          const [createdVer] = await tx
            .insert(agentVersion)
            .values({
              agentId: found.id,
              versionNumber: (latest?.versionNumber ?? 0) + 1,
              systemPrompt:
                body.systemPrompt ??
                latest?.systemPrompt ??
                "You are a helpful support assistant.",
              modelName: body.modelName ?? latest?.modelName ?? "gpt-4o-mini",
              temperature: body.temperature ?? latest?.temperature ?? 0.2,
              refusalPhrase:
                body.refusalPhrase ??
                latest?.refusalPhrase ??
                DEFAULT_REFUSAL_PHRASE,
              createdBy: userId,
            })
            .returning();
          createdVersion = createdVer ?? null;
        }

        return { updated: updatedAgent, newVersion: createdVersion };
      });

      return c.json({ agent: updated, version: newVersion });
    },
  )
  .post(
    "/:agentId/releases",
    (c, next) =>
      enforceOrganizationPermission({
        organizationId: c.req.param("id"),
        permissions: { agent: ["publish"] },
      })(c, next),
    validate("json", publishReleaseSchema),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";
      const userId = c.var.user.id;
      const body = c.req.valid("json");

      const found = await assertAgentInWorkspace(workspaceId, agentId);

      const [latestVersion] = await db
        .select()
        .from(agentVersion)
        .where(eq(agentVersion.agentId, found.id))
        .orderBy(desc(agentVersion.versionNumber))
        .limit(1);

      if (!latestVersion) {
        throw new HttpException(HttpStatusCode.BAD_REQUEST, {
          code: "agent.no_version",
          message: "Create an agent version before publishing",
        });
      }

      const release = await db.transaction(async (tx) => {
        const [createdRelease] = await tx
          .insert(agentRelease)
          .values({
            agentId: found.id,
            versionId: latestVersion.id,
            publishedBy: userId,
            changelog: body.changelog,
          })
          .returning();

        if (!createdRelease) {
          throw new HttpException(HttpStatusCode.INTERNAL_SERVER_ERROR, {
            code: "error.general",
            message: "Failed to publish release",
          });
        }

        await tx
          .update(agent)
          .set({ currentReleaseId: createdRelease.id, status: "active" })
          .where(eq(agent.id, found.id));

        await tx.insert(auditEvent).values({
          workspaceId,
          actorType: "user",
          actorId: userId,
          action: "agent.publish",
          resourceType: "agent",
          resourceId: found.id,
          diff: { releaseId: createdRelease.id, versionId: latestVersion.id },
        });

        return createdRelease;
      });

      return c.json({ release }, 201);
    },
  )
  .delete(
    "/:agentId",
    (c, next) =>
      enforceOrganizationPermission({
        organizationId: c.req.param("id"),
        permissions: { agent: ["delete"] },
      })(c, next),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";
      const userId = c.var.user.id;

      const [deleted] = await db
        .delete(agent)
        .where(and(eq(agent.id, agentId), eq(agent.workspaceId, workspaceId)))
        .returning({ id: agent.id });

      if (!deleted) {
        throw new HttpException(HttpStatusCode.NOT_FOUND, {
          code: "error.not_found",
          message: "Agent not found",
        });
      }

      await db.insert(auditEvent).values({
        workspaceId,
        actorType: "user",
        actorId: userId,
        action: "agent.delete",
        resourceType: "agent",
        resourceId: deleted.id,
      });

      return c.json({ deleted: true, agentId: deleted.id });
    },
  )
  .get(
    "/:agentId/domains",
    (c, next) =>
      enforceMembership({
        organizationId: c.req.param("id") ?? "",
      })(c, next),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";
      const found = await assertAgentInWorkspace(workspaceId, agentId);

      const domains = await db
        .select()
        .from(allowedDomain)
        .where(eq(allowedDomain.agentId, found.id));

      return c.json({ domains });
    },
  )
  .post(
    "/:agentId/domains",
    (c, next) =>
      enforceOrganizationPermission({
        organizationId: c.req.param("id"),
        permissions: { agent: ["update"] },
      })(c, next),
    validate("json", addAllowedDomainSchema),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";
      const body = c.req.valid("json");
      const found = await assertAgentInWorkspace(workspaceId, agentId);

      const [existing] = await db
        .select()
        .from(allowedDomain)
        .where(
          and(
            eq(allowedDomain.agentId, found.id),
            eq(allowedDomain.domain, body.domain),
          ),
        )
        .limit(1);

      if (existing) {
        throw new HttpException(HttpStatusCode.CONFLICT, {
          code: "agent.domain_conflict",
          message: "Domain is already in the allowlist",
        });
      }

      const [created] = await db
        .insert(allowedDomain)
        .values({
          agentId: found.id,
          domain: body.domain,
        })
        .returning();

      return c.json({ domain: created }, 201);
    },
  )
  .delete(
    "/:agentId/domains/:domainId",
    (c, next) =>
      enforceOrganizationPermission({
        organizationId: c.req.param("id"),
        permissions: { agent: ["update"] },
      })(c, next),
    async (c) => {
      const workspaceId = c.req.param("id") ?? "";
      const agentId = c.req.param("agentId") ?? "";
      const domainId = c.req.param("domainId") ?? "";
      const found = await assertAgentInWorkspace(workspaceId, agentId);

      const [deleted] = await db
        .delete(allowedDomain)
        .where(
          and(
            eq(allowedDomain.id, domainId),
            eq(allowedDomain.agentId, found.id),
          ),
        )
        .returning({ id: allowedDomain.id });

      if (!deleted) {
        throw new HttpException(HttpStatusCode.NOT_FOUND, {
          code: "error.not_found",
          message: "Allowed domain not found",
        });
      }

      return c.json({ deleted: true, domainId: deleted.id });
    },
  )
  .route("/:agentId/sources", knowledgeRouter)
  .route("/:agentId/chat", chatRouter);
