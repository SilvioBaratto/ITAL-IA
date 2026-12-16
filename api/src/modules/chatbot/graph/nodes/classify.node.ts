import { Logger } from '@nestjs/common';
import type { Runnable, RunnableConfig } from '@langchain/core/runnables';
import type { BaseMessageLike } from '@langchain/core/messages';
import { buildClassifyMessages } from '../prompts/classify.prompt';
import type { ChatGraphStateType } from '../chat-graph.state';
import type { QueryClassification } from '../schemas/query-classification.schema';

/** Classification applied when the LLM call fails: no category filter, no comune. */
const EMPTY_CLASSIFICATION: QueryClassification = { categories: [], comune: null };

/**
 * Conversation turns passed to the classifier. Only recent context is
 * included because older turns rarely change category intent — the
 * classifier needs to handle follow-ups like "e a Udine?" which only make
 * sense with the immediately preceding question.
 */
const CLASSIFIER_HISTORY_TURNS = 6;

/**
 * Builds the LangGraph node that classifies the user's question into POI
 * categories and an optional comune, narrowing the Qdrant search that
 * follows it in the graph.
 *
 * @param classifierRunnable - Structured-output runnable (built elsewhere
 *   from `chatModel.withStructuredOutput(QueryClassificationSchema, ...)`)
 *   that turns classify messages into a `QueryClassification`.
 * @param logger - Logger used to record classification failures.
 * @returns A LangGraph node function. On a classifier failure it logs a
 *   warning and resolves to an unfiltered classification rather than
 *   throwing, so a transient LLM error only widens retrieval to the whole
 *   region instead of aborting the whole chat turn.
 */
export function createClassifyNode(
  classifierRunnable: Runnable<BaseMessageLike[], QueryClassification>,
  logger: Logger,
) {
  return async (
    state: ChatGraphStateType,
    config?: RunnableConfig,
  ): Promise<Partial<ChatGraphStateType>> => {
    const messages = buildClassifyMessages({
      question: state.question,
      region: state.regionDisplay,
      recentHistory: state.conversationHistory.slice(-CLASSIFIER_HISTORY_TURNS).join('\n'),
    });

    try {
      const classification = await classifierRunnable.invoke(messages, config);
      return { classification };
    } catch (error) {
      logger.warn(`Query classification failed, proceeding unfiltered: ${error}`);
      return { classification: EMPTY_CLASSIFICATION };
    }
  };
}
