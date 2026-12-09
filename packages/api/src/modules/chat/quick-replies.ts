/**
 * Quick replies of a flow reply (issue #494), as stored on the message
 * (`metadata.flow.buttons`). Read by the public message serializer (widget
 * and hosted page buttons) and the WhatsApp outbox (interactive replies).
 * Pure: anything malformed is dropped.
 */
export interface QuickReply {
  id: string;
  label: string;
}

export function quickRepliesOf(
  metadata: Record<string, unknown> | null | undefined,
): QuickReply[] {
  const flow = metadata?.flow;
  if (!flow || typeof flow !== "object") return [];
  const buttons = (flow as { buttons?: unknown }).buttons;
  if (!Array.isArray(buttons)) return [];
  return buttons.flatMap((button: unknown) => {
    if (!button || typeof button !== "object") return [];
    const { id, label } = button as { id?: unknown; label?: unknown };
    return typeof id === "string" && typeof label === "string" && label
      ? [{ id, label }]
      : [];
  });
}
