import * as z from "zod";

import { workspaceIdSchema } from "./errors";

export const evaluationFixtureSchema = z.object({
  workspaceId: workspaceIdSchema,
  id: z.string().min(1),
  question: z.string().min(1),
  retrievedContext: z.array(z.string()),
  generatedAnswer: z.string(),
  groundTruthAnswer: z.string().optional(),
});

export const evaluationScoreResultSchema = z.object({
  fixtureId: z.string().min(1),
  contextRelevance: z.number().min(0).max(1),
  groundedness: z.number().min(0).max(1),
  answerRelevance: z.number().min(0).max(1),
  passed: z.boolean(),
  refusalCompliant: z.boolean(),
});

export type EvaluationFixture = z.infer<typeof evaluationFixtureSchema>;
export type EvaluationScoreResult = z.infer<typeof evaluationScoreResultSchema>;

export interface IEvaluationProvider {
  evaluateFixture(fixture: EvaluationFixture): Promise<EvaluationScoreResult>;
  evaluateBatch(
    fixtures: EvaluationFixture[],
  ): Promise<EvaluationScoreResult[]>;
}
