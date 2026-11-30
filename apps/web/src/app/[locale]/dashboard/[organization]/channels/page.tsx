import { getMetadata } from "~/lib/metadata";
import { ChannelsView } from "~/modules/channels/components/channels-view";

export const generateMetadata = getMetadata({
  title: "common:channels",
  description: "dashboard:channels.description",
});

export default function ChannelsPage() {
  return <ChannelsView />;
}
