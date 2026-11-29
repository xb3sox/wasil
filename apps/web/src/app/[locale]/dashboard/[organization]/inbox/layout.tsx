import { InboxView } from "~/modules/inbox/components/inbox-view";

/**
 * The inbox shell lives in the layout so the list (filters, scroll, loaded
 * pages) survives moving between conversations. The selected conversation is
 * the `[conversationId]` segment, read by `InboxView`.
 */
export default function InboxLayout() {
  return <InboxView />;
}
