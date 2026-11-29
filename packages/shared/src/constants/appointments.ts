/**
 * Appointment request statuses and the staff transition table. One source for
 * the API (which enforces it, illegal moves are a 409) and the dashboard
 * (which only uses it to enable the right buttons). The API tests assert the
 * statuses match the database enum.
 */
export const APPOINTMENT_STATUSES = [
  "requested",
  "confirmed",
  "rescheduled",
  "rejected",
  "cancelled",
  "completed",
] as const;

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const APPOINTMENT_TRANSITIONS = {
  confirm: { from: ["requested", "rescheduled"], to: "confirmed" },
  reschedule: {
    from: ["requested", "confirmed", "rescheduled"],
    to: "rescheduled",
  },
  reject: { from: ["requested"], to: "rejected" },
  cancel: { from: ["requested", "confirmed", "rescheduled"], to: "cancelled" },
  complete: { from: ["confirmed", "rescheduled"], to: "completed" },
} as const satisfies Record<
  string,
  { from: readonly AppointmentStatus[]; to: AppointmentStatus }
>;

export type AppointmentAction = keyof typeof APPOINTMENT_TRANSITIONS;
