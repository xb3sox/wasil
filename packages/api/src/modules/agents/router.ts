import { Hono } from "hono";
import * as z from "zod";

import { and, desc, eq } from "@workspace/db";
import {
  agent,
  agentRelease,
  agentVersion,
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

const updateAgentSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(500).optional(),
  systemPrompt: z.string().trim().min(1).max(10_000).optional(),
  modelName: z.string().trim().min(1).max(100).optional(),
  temperature: z.number().min(0).max(2).optional(),
  refusalPhrase: z.string().trim().min(1).max(500).optional(),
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
      const [created] = await db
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

      const [v1] = await db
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

      const [updated] = await db
        .update(agent)
        .set({
          name: body.name ?? found.name,
          description:
            body.description !== undefined
              ? body.description
              : found.description,
        })
        .where(eq(agent.id, found.id))
        .returning();

      let newVersion = null;
      if (
        body.systemPrompt !== undefined ||
        body.modelName !== undefined ||
        body.temperature !== undefined ||
        body.refusalPhrase !== undefined
      ) {
        const [latest] = await db
          .select()
          .from(agentVersion)
          .where(eq(agentVersion.agentId, found.id))
          .orderBy(desc(agentVersion.versionNumber))
          .limit(1);

        const [createdVer] = await db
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
        newVersion = createdVer ?? null;
      }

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

      const [release] = await db
        .insert(agentRelease)
        .values({
          agentId: found.id,
          versionId: latestVersion.id,
          publishedBy: userId,
          changelog: body.changelog,
        })
        .returning();

      await db
        .update(agent)
        .set({ currentReleaseId: release!.id, status: "active" })
        .where(eq(agent.id, found.id));

      await db.insert(auditEvent).values({
        workspaceId,
        actorType: "user",
        actorId: userId,
        action: "agent.publish",
        resourceType: "agent",
        resourceId: found.id,
        diff: { releaseId: release!.id, versionId: latestVersion.id },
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
  .route("/:agentId/sources", knowledgeRouter)
  .route("/:agentId/chat", chatRouter);
