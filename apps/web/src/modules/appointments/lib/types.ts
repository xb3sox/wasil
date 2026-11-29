import type { InferResponseType } from "hono/client";
import type { api } from "~/lib/api/client";

type Appointments = (typeof api.organizations)[":id"]["appointments"];

export type AppointmentSummary = InferResponseType<
  Appointments["$get"],
  200
>["appointments"][number];

export type AppointmentDetail = InferResponseType<
  Appointments[":appointmentId"]["$get"],
  200
>["appointment"];
