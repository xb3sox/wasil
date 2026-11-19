import { DEFAULT_REFUSAL_PHRASE } from "../chat/refusal-guard";
import { assertWorkspaceId, evaluationFixtureSchema } from "../core/contracts";

import type {
  EvaluationFixture,
  EvaluationScoreResult,
  IEvaluationProvider,
} from "../core/contracts";

const EVAL_STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "can",
  "do",
  "does",
  "for",
  "from",
  "how",
  "i",
  "if",
  "in",
  "into",
  "is",
  "it",
  "me",
  "my",
  "of",
  "on",
  "or",
  "our",
  "that",
  "the",
  "this",
  "to",
  "we",
  "what",
  "when",
  "where",
  "which",
  "who",
  "why",
  "with",
  "you",
  "your",
]);

export interface CitationAnalysis {
  rawIndices: number[];
  validIndices: number[];
  invalidIndices: number[];
  hasPhantomCitation: boolean;
}

export function analyzeCitations(
  answer: string,
  contextCount: number,
): CitationAnalysis {
  const rawIndices: number[] = [];
  const validSet = new Set<number>();
  const invalidSet = new Set<number>();

  const regex = /\[(\d+)\]/g;
  let match = regex.exec(answer);
  while (match !== null) {
    const idx = Number.parseInt(match[1] ?? "", 10);
    rawIndices.push(idx);
    if (idx >= 1 && idx <= contextCount) {
      validSet.add(idx);
    } else {
      invalidSet.add(idx);
    }
    match = regex.exec(answer);
  }

  const invalidIndices = [...invalidSet].sort((a, b) => a - b);
  return {
    rawIndices,
    validIndices: [...validSet].sort((a, b) => a - b),
    invalidIndices,
    hasPhantomCitation: invalidIndices.length > 0,
  };
}

function tokenizeContent(text: string): string[] {
  const matches = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return matches.filter(
    (token) => token.length >= 2 && !EVAL_STOP_WORDS.has(token),
  );
}

/**
 * Generates conservative morphological variants without prefix truncation, so
 * legitimate inflections match (e.g. plans/plan, deleting/delete, copies/copy)
 * while unrelated words sharing initial characters (refund/refuse) never collide.
 */
export function getTokenMorphologicalForms(token: string): string[] {
  const lower = token.toLowerCase();
  const forms = new Set<string>([lower]);

  if (lower.length >= 5 && lower.endsWith("ies")) {
    forms.add(`${lower.slice(0, -3)}y`);
  }
  if (lower.length >= 5 && /(?:ches|shes|xes|zes|sses)$/.test(lower)) {
    forms.add(lower.slice(0, -2));
  }
  if (
    lower.length >= 4 &&
    lower.endsWith("s") &&
    !lower.endsWith("ss") &&
    !lower.endsWith("us") &&
    !lower.endsWith("is")
  ) {
    forms.add(lower.slice(0, -1));
  }
  if (lower.length >= 6 && lower.endsWith("ed")) {
    const stem = lower.slice(0, -2);
    forms.add(stem);
    forms.add(`${stem}e`);
    if (stem.length >= 4 && stem[stem.length - 1] === stem[stem.length - 2]) {
      forms.add(stem.slice(0, -1));
    }
  }
  if (lower.length >= 6 && lower.endsWith("ing")) {
    const stem = lower.slice(0, -3);
    forms.add(stem);
    forms.add(`${stem}e`);
    if (stem.length >= 4 && stem[stem.length - 1] === stem[stem.length - 2]) {
      forms.add(stem.slice(0, -1));
    }
  }

  return [...forms];
}

export function tokenSupportedInCorpus(
  token: string,
  corpusTokens: string[],
): boolean {
  const targetForms = new Set(getTokenMorphologicalForms(token));
  for (const candidate of corpusTokens) {
    for (const candidateForm of getTokenMorphologicalForms(candidate)) {
      if (targetForms.has(candidateForm)) {
        return true;
      }
    }
  }
  return false;
}

function computeTokenCoverage(
  sourceTokens: string[],
  targetTokens: string[],
): number {
  const uniqueSource = [...new Set(sourceTokens)];
  if (uniqueSource.length === 0) {
    return 1;
  }
  if (targetTokens.length === 0) {
    return 0;
  }
  let matched = 0;
  for (const token of uniqueSource) {
    if (tokenSupportedInCorpus(token, targetTokens)) {
      matched += 1;
    }
  }
  return Number((matched / uniqueSource.length).toFixed(4));
}

function stripAnswerBoilerplate(answer: string): string {
  return answer
    .replace(/^Based on the available sources:\s*/i, "")
    .replace(/\[\d+\]/g, " ")
    .trim();
}

export function createRagasEvaluationProvider(
  options: { refusalPhrase?: string } = {},
): IEvaluationProvider {
  const refusalPhrase = (
    options.refusalPhrase ?? DEFAULT_REFUSAL_PHRASE
  ).trim();

  async function evaluateFixture(
    fixture: EvaluationFixture,
  ): Promise<EvaluationScoreResult> {
    const parsed = evaluationFixtureSchema.parse(fixture);
    assertWorkspaceId(parsed.workspaceId);

    const trimmedAnswer = parsed.generatedAnswer.trim();
    const isRefusal = trimmedAnswer === refusalPhrase;
    const hasContext = parsed.retrievedContext.length > 0;
    const citations = analyzeCitations(
      parsed.generatedAnswer,
      parsed.retrievedContext.length,
    );

    const questionTokens = tokenizeContent(parsed.question);
    const allContextTokens = tokenizeContent(parsed.retrievedContext.join(" "));

    const contextRelevance = hasContext
      ? computeTokenCoverage(questionTokens, allContextTokens)
      : 0;

    let groundedness = 0;
    if (isRefusal) {
      groundedness = 1;
    } else if (
      hasContext &&
      !citations.hasPhantomCitation &&
      citations.validIndices.length > 0
    ) {
      const claimTokens = tokenizeContent(
        stripAnswerBoilerplate(parsed.generatedAnswer),
      );
      const citedContextText = citations.validIndices
        .map((idx) => parsed.retrievedContext[idx - 1] ?? "")
        .join(" ");
      const citedTokens = tokenizeContent(citedContextText);
      groundedness =
        claimTokens.length > 0
          ? computeTokenCoverage(claimTokens, citedTokens)
          : 0;
    }

    let answerRelevance = 0;
    if (isRefusal) {
      answerRelevance = hasContext ? 0 : 1;
    } else {
      const claimTokens = tokenizeContent(
        stripAnswerBoilerplate(parsed.generatedAnswer),
      );
      if (claimTokens.length > 0) {
        const questionInAnswer = computeTokenCoverage(
          questionTokens,
          claimTokens,
        );
        const citedText = citations.validIndices
          .map((idx) => parsed.retrievedContext[idx - 1] ?? "")
          .join(" ");
        const questionInCited = citedText
          ? computeTokenCoverage(questionTokens, tokenizeContent(citedText))
          : 0;
        answerRelevance =
          questionInAnswer > 0
            ? Math.min(
                1,
                Number(
                  (0.65 * questionInAnswer + 0.35 * questionInCited).toFixed(4),
                ),
              )
            : 0;
      }
    }

    const refusalCompliant = !hasContext
      ? isRefusal
      : !isRefusal && !citations.hasPhantomCitation;

    const passed = !hasContext
      ? isRefusal
      : refusalCompliant &&
        citations.validIndices.length > 0 &&
        groundedness >= 0.95 &&
        contextRelevance >= 0.5 &&
        answerRelevance >= 0.5;

    return {
      fixtureId: parsed.id,
      contextRelevance,
      groundedness,
      answerRelevance,
      passed,
      refusalCompliant,
    };
  }

  return {
    evaluateFixture,
    async evaluateBatch(fixtures: EvaluationFixture[]) {
      return Promise.all(fixtures.map((f) => evaluateFixture(f)));
    },
  };
}
