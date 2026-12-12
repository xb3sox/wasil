import { createHash } from "node:crypto";

import { eq } from "@workspace/db";
import { organization, trialRedemption } from "@workspace/db/schema";
import { db } from "@workspace/db/server";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** A store identity a trial is keyed on (#669). */
export interface TrialIdentity {
  kind: "salla" | "zid" | "whatsapp";
  id: string;
}

/** When the workspace's free trial ends (#71); null if it never had one. */
export const getWorkspaceTrialEndsAt = async (
  workspaceId: string,
): Promise<Date | null> => {
  const [workspace] = await db
    .select({ trialEndsAt: organization.trialEndsAt })
    .from(organization)
    .where(eq(organization.id, workspaceId))
    .limit(1);
  return workspace?.trialEndsAt ?? null;
};

const hashTrialIdentity = ({ kind, id }: TrialIdentity) =>
  createHash("sha256").update(`${kind}:${id}`).digest("hex");

/**
 * Keys the workspace's trial on a store it connects (#669): the first
 * workspace with a trial to connect a Salla/Zid store or WhatsApp number
 * redeems it for good; any other workspace connecting it ends its running
 * trial now, so a new email does not get a second trial for the same
 * store. A workspace that never had a trial records nothing. Run it in the
 * connect transaction. Returns whether a running trial was ended.
 */
export const claimTrialIdentity = async (
  tx: Tx,
  workspaceId: string,
  identity: TrialIdentity,
  now = new Date(),
): Promise<boolean> => {
  const [workspace] = await tx
    .select({ trialEndsAt: organization.trialEndsAt })
    .from(organization)
    .where(eq(organization.id, workspaceId))
    .for("update")
    .limit(1);
  if (!workspace?.trialEndsAt) return false;

  const identityHash = hashTrialIdentity(identity);
  const [claimed] = await tx
    .insert(trialRedemption)
    .values({ identityHash, workspaceId, redeemedAt: now })
    .onConflictDoNothing()
    .returning({ identityHash: trialRedemption.identityHash });
  if (claimed) return false;

  const [redeemed] = await tx
    .select({ workspaceId: trialRedemption.workspaceId })
    .from(trialRedemption)
    .where(eq(trialRedemption.identityHash, identityHash))
    .limit(1);
  if (redeemed?.workspaceId === workspaceId) return false;
  if (workspace.trialEndsAt.getTime() <= now.getTime()) return false;

  await tx
    .update(organization)
    .set({ trialEndsAt: now })
    .where(eq(organization.id, workspaceId));
  return true;
};
