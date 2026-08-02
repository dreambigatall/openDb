export { AiCore } from './AiCore.js'
export { buildSystemPrompt, detectModule, detectIntent, MODULE_HINTS } from './prompts.js'
export { buildFeaturePlanPrompt, parseFeaturePlan } from './featurePlanImpl.js'
export { buildSchemaExplanationPrompt, parseSchemaExplanation } from './schemaExplainImpl.js'
export type {
  SchemaExplanation,
  SchemaExplanationColumn,
  SchemaExplanationRelationship,
} from './schemaExplainImpl.js'
export type { FeaturePlan, FeaturePlanEntity, FeaturePlanRelationship } from './featurePlanImpl.js'
export {
  createProvider,
  ClaudeProvider,
  OpenAIProvider,
  GeminiProvider,
  GrokProvider,
} from './providers/index.js'
export type { AiQueryResult, AiCoreOptions, AiTelemetryEvent, ResponseMode } from './AiCore.js'
export type { LLMProvider, LLMResponse, ProviderConfig, ProviderName } from './providers/index.js'
