import { getMetadata } from "~/lib/metadata";
import { LeadsView } from "~/modules/leads/components/leads-view";

export const generateMetadata = getMetadata({
  title: "common:leads",
  description: "dashboard:leads.description",
});

export default function LeadsPage() {
  return <LeadsView />;
}
