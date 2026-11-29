"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useTranslation } from "@workspace/i18n";
import { toast } from "@workspace/ui-web/toast";

import { errorKeyOf } from "~/modules/common/records/errors";

import { appointments } from "./api";

/**
 * Staff actions on an appointment request, with translated toasts. A 409
 * (someone else moved it first) or 404 refetches so the buttons match the
 * server again. A 422 for a missing time is left to the caller: it keeps its
 * dialog open and focuses the picker (see `onTimeRequired`).
 */
export function useAppointmentAction(
  organizationId: string,
  onTimeRequired?: (appointmentId: string) => void,
) {
  const { t } = useTranslation("dashboard");
  const queryClient = useQueryClient();

  const refresh = (appointmentId: string) =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: [...appointments.key(organizationId), "list"],
      }),
      queryClient.invalidateQueries({
        queryKey: appointments.queries.detail(organizationId, appointmentId)
          .queryKey,
      }),
    ]);

  return useMutation({
    ...appointments.mutations.act,
    onSuccess: async (data, { appointmentId, action }) => {
      queryClient.setQueryData(
        appointments.queries.detail(organizationId, appointmentId).queryKey,
        data.appointment,
      );
      toast.add({ title: t(`appointments.done.${action}`), type: "success" });
      await refresh(appointmentId);
    },
    onError: (error, { appointmentId }) => {
      const key = errorKeyOf(error);
      toast.add({ title: t(`records.${key}`), type: "error" });
      if (key === "errorTimeRequired") onTimeRequired?.(appointmentId);
      else void refresh(appointmentId);
    },
  });
}
