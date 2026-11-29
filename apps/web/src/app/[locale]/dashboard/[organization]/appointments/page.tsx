import { getMetadata } from "~/lib/metadata";
import { AppointmentsView } from "~/modules/appointments/components/appointments-view";

export const generateMetadata = getMetadata({
  title: "common:appointments",
  description: "dashboard:appointments.description",
});

export default function AppointmentsPage() {
  return <AppointmentsView />;
}
