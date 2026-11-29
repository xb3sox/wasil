import type { InferResponseType } from "hono/client";
import type { api } from "~/lib/api/client";

type Leads = (typeof api.organizations)[":id"]["leads"];

export type LeadSummary = InferResponseType<
  Leads["$get"],
  200
>["leads"][number];

export type LeadDetail = InferResponseType<
  Leads[":leadId"]["$get"],
  200
>["lead"];
