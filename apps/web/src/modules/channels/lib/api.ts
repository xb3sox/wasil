import { mutationOptions, queryOptions } from "@tanstack/react-query";

import { api } from "~/lib/api/client";
import { unwrap } from "~/modules/common/records/errors";

import type { CreateConnectionBody } from "./state";
import type { InferResponseType } from "hono/client";

const KEY = "channels";

const whatsapp = () => api.organizations[":id"].whatsapp.connections;

type ConnectionsRoute =
  (typeof api.organizations)[":id"]["whatsapp"]["connections"];

export type ConnectionList = InferResponseType<ConnectionsRoute["$get"], 200>;
export type Connection = ConnectionList["connections"][number];

export interface ConnectionPatch {
  agentId?: string;
  sandbox?: boolean;
  status?: "pending" | "disabled";
  accessToken?: string;
  appSecret?: string;
  regenerateVerifyToken?: true;
}

const queries = {
  connections: (organizationId: string) =>
    queryOptions({
      queryKey: [KEY, organizationId, "connections"],
      queryFn: () => unwrap(whatsapp().$get({ param: { id: organizationId } })),
    }),
};

/**
 * Secrets only ever travel in these mutation variables. Callers reset the
 * mutation right after success so they do not linger in the mutation cache.
 */
const mutations = {
  create: mutationOptions({
    mutationKey: [KEY, "create"],
    mutationFn: ({
      organizationId,
      body,
    }: {
      organizationId: string;
      body: CreateConnectionBody;
    }) =>
      unwrap(
        whatsapp().$post({
          param: { id: organizationId },
          json: body,
        }),
      ),
  }),
  update: mutationOptions({
    mutationKey: [KEY, "update"],
    mutationFn: ({
      organizationId,
      connectionId,
      patch,
    }: {
      organizationId: string;
      connectionId: string;
      patch: ConnectionPatch;
    }) =>
      unwrap(
        whatsapp()[":connectionId"].$patch({
          param: { id: organizationId, connectionId },
          json: patch,
        }),
      ),
  }),
  simulate: mutationOptions({
    mutationKey: [KEY, "simulate"],
    mutationFn: ({
      organizationId,
      connectionId,
      from,
      text,
    }: {
      organizationId: string;
      connectionId: string;
      from: string;
      text: string;
    }) =>
      unwrap(
        api.organizations[":id"].whatsapp.simulate.$post({
          param: { id: organizationId },
          json: { connectionId, from: from.trim(), text: text.trim() },
        }),
      ),
  }),
};

export const channels = {
  queries,
  mutations,
  key: (organizationId: string) => [KEY, organizationId],
};
