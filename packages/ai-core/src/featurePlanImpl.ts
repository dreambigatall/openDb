import type { RelationEdge, SchemaContext } from '@erp-copilot/types'

export interface FeaturePlanEntity {
  name: string
  role: string
  why: string
  fields: string[]
}

export interface FeaturePlanRelationship {
  from: string
  to: string
  via: string
  kind: 'foreign_key' | 'inferred' | 'unknown'
}

export interface FeaturePlan {
  title: string
  summary: string
  recommendedApproach: string
  entities: FeaturePlanEntity[]
  relationships: FeaturePlanRelationship[]
  implementationSteps: string[]
  risks: string[]
  openQuestions: string[]
  confidence: 'high' | 'medium' | 'low'
  evidence: string[]
}

function formatSchema(schema: SchemaContext): string {
  return schema.collections
    .map((collection) => {
      const fields = collection.fields
        .map((field) => `- ${field.name}: ${field.type}${field.nullable ? ' (nullable)' : ''}`)
        .join('\n')
      return `${collection.name} (~${String(collection.estimatedCount)} records)\n${fields}`
    })
    .join('\n\n')
}

function formatRelations(relations: RelationEdge[]): string {
  if (relations.length === 0) return 'No explicit or inferred relationships were discovered.'
  return relations
    .map((relation) => {
      const left = relation.fromField ? `${relation.from}.${relation.fromField}` : relation.from
      const right = relation.toField ? `${relation.to}.${relation.toField}` : relation.to
      const reason = relation.reason ? ` (${relation.reason})` : ''
      return `- ${left} -> ${right}; kind=${relation.kind}; confidence=${String(Math.round(relation.confidence * 100))}%${reason}`
    })
    .join('\n')
}

export function buildFeaturePlanPrompt(schema: SchemaContext, relations: RelationEdge[]): string {
  const dbLabel = schema.dbType === 'mongodb' ? 'MongoDB collections' : 'PostgreSQL tables'
  return `You are a senior software architect helping a developer plan a new feature in an existing ERP system.

The system has read-only access to ${dbLabel}. Do not write SQL, migrations, or commands that modify the database. Do not invent tables, columns, or relationships. You may recommend future changes, but label them as proposals.

DATABASE: ${schema.dbName}

SCHEMA:
${formatSchema(schema)}

DISCOVERED RELATIONSHIPS:
${formatRelations(relations)}

Return ONLY valid JSON with this exact shape:
{
  "title": "short feature name",
  "summary": "what the feature needs to accomplish",
  "recommendedApproach": "the safest approach based on the discovered structure",
  "entities": [{"name":"existing table or collection","role":"how it participates","why":"why it matters","fields":["existing.field"]}],
  "relationships": [{"from":"table","to":"table","via":"field or relationship description","kind":"foreign_key|inferred|unknown"}],
  "implementationSteps": ["ordered steps for the developer"],
  "risks": ["specific risks or unknowns"],
  "openQuestions": ["questions the developer should answer before coding"],
  "confidence": "high|medium|low",
  "evidence": ["short facts from the schema that support the recommendation"]
}

Rules:
- Focus on architecture and implementation planning, not database execution.
- Use only entities and fields present in the schema for evidence.
- Keep the response concise: at most 8 entities, 8 relationships, 7 implementation steps, 5 risks, 5 questions, and 8 evidence items.
- If a relationship is inferred, say so clearly and lower confidence when appropriate.
- If the request is ambiguous, provide a useful provisional plan and put the ambiguity in openQuestions.
- Never claim to understand application code, API behavior, permissions, or business rules that were not provided.`
}

export function parseFeaturePlan(text: string): FeaturePlan | null {
  try {
    const clean = text.replace(/```json|```/g, '').trim()
    const parsed = JSON.parse(clean) as Partial<FeaturePlan>
    if (
      typeof parsed.title !== 'string' ||
      typeof parsed.summary !== 'string' ||
      typeof parsed.recommendedApproach !== 'string' ||
      !Array.isArray(parsed.entities) ||
      !Array.isArray(parsed.relationships) ||
      !Array.isArray(parsed.implementationSteps) ||
      !Array.isArray(parsed.risks) ||
      !Array.isArray(parsed.openQuestions) ||
      !Array.isArray(parsed.evidence)
    )
      return null

    const asStrings = (values: unknown[], max: number): string[] =>
      values
        .filter((value): value is string => typeof value === 'string')
        .map((value) => value.trim())
        .filter(Boolean)
        .slice(0, max)

    const entities = (parsed.entities as unknown[])
      .filter(
        (entity): entity is Record<string, unknown> =>
          typeof entity === 'object' && entity !== null && !Array.isArray(entity),
      )
      .map((entity) => ({
        name: typeof entity['name'] === 'string' ? entity['name'] : 'Unknown entity',
        role: typeof entity['role'] === 'string' ? entity['role'] : 'Relevant entity',
        why: typeof entity['why'] === 'string' ? entity['why'] : 'Referenced by the model',
        fields: Array.isArray(entity['fields']) ? asStrings(entity['fields'], 12) : [],
      }))
      .slice(0, 8)

    const relationships = (parsed.relationships as unknown[])
      .filter(
        (relationship): relationship is Record<string, unknown> =>
          typeof relationship === 'object' && relationship !== null && !Array.isArray(relationship),
      )
      .map(
        (relationship): FeaturePlanRelationship => ({
          from: typeof relationship['from'] === 'string' ? relationship['from'] : 'Unknown',
          to: typeof relationship['to'] === 'string' ? relationship['to'] : 'Unknown',
          via:
            typeof relationship['via'] === 'string'
              ? relationship['via']
              : 'Relationship details unavailable',
          kind:
            relationship['kind'] === 'foreign_key' ||
            relationship['kind'] === 'inferred' ||
            relationship['kind'] === 'unknown'
              ? relationship['kind']
              : 'unknown',
        }),
      )
      .slice(0, 8)

    return {
      title: parsed.title.trim(),
      summary: parsed.summary.trim(),
      recommendedApproach: parsed.recommendedApproach.trim(),
      entities,
      relationships,
      implementationSteps: asStrings(parsed.implementationSteps, 7),
      risks: asStrings(parsed.risks, 5),
      openQuestions: asStrings(parsed.openQuestions, 5),
      confidence:
        parsed.confidence === 'high' || parsed.confidence === 'medium' ? parsed.confidence : 'low',
      evidence: asStrings(parsed.evidence, 8),
    }
  } catch {
    return null
  }
}
