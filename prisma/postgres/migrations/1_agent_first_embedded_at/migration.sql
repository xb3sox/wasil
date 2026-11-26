-- ISSUE-107 P3-1: Agent.firstEmbeddedAt — first verified external widget embed
-- (embed-ping signal; our own origin's live preview is excluded server-side).
ALTER TABLE "Agent" ADD COLUMN "firstEmbeddedAt" TIMESTAMP(3);
