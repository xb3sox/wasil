import type { InferResponseType } from "hono/client";
import type { api } from "~/lib/api/client";

type Inbox = (typeof api.organizations)[":id"]["inbox"];
type ConversationRoute = Inbox["conversations"][":conversationId"];

export type ConversationSummary = InferResponseType<
  Inbox["conversations"]["$get"],
  200
>["conversations"][number];

export type InboxMessage = InferResponseType<
  ConversationRoute["messages"]["$get"],
  200
>["messages"][number];

export type InboxTeams = InferResponseType<Inbox["teams"]["$get"], 200>;
