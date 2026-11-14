// Wizard-shared bits — extracted from agent-wizard.tsx (ISSUE-087 mechanical
// split): pending-source shape, pending-item id generator, step key list.
export interface PendingSource {
  key: string;
  kind: "TEXT" | "URL" | "FAQ";
  title: string;
  text?: string;
  url?: string;
  question?: string;
  answer?: string;
}

let pseq = 0;
export const pnext = () => `ps-${Date.now().toString(36)}-${pseq++}`;

export const STEPS = ["agents.stepBusiness", "agents.stepPurpose", "agents.stepKnowledge", "agents.stepPersona", "agents.stepPreview", "agents.stepPublish"] as const;
