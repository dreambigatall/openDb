import type { CollectionSchema, RelationEdge, SchemaContext } from '@erp-copilot/types'

export interface SchemaExplanationColumn {
  name: string
  type: string
  nullable: boolean
  role: string
  meaning: string
  confidence: 'high' | 'medium' | 'low'
}

export interface SchemaExplanationRelationship {
  direction: 'incoming' | 'outgoing' | 'inferred'
  relatedEntity: string
  via: string
  kind: 'foreign_key' | 'inferred' | 'unknown'
  confidence: 'high' | 'medium' | 'low'
  explanation: string
}

export interface SchemaExplanation {
  entityName: string
  summary: string
  columns: SchemaExplanationColumn[]
  relationships: SchemaExplanationRelationship[]
  relatedEntities: string[]
  usageHints: string[]
  risks: string[]
  confidence: 'high' | 'medium' | 'low'
  evidence: string[]
}

function formatCollection(collection: CollectionSchema): string {
  return `${collection.name}\n${collection.fields
    .map((field) => `- ${field.name}: ${field.type}${field.nullable ? ' (nullable)' : ''}`)
    .join('\n')}`
}

export function buildSchemaExplanationPrompt(
  schema: SchemaContext,
  selectedName: string,
  relations: RelationEdge[],
): string {
  const selected = schema.collections.find((collection) => collection.name === selectedName)
  const selectedRelations = relations.filter(
    (relation) => relation.from === selectedName || relation.to === selectedName,
  )
  const relatedNames = new Set(
    selectedRelations.map((relation) =>
      relation.from === selectedName ? relation.to : relation.from,
    ),
  )
  const related = schema.collections.filter((collection) => relatedNames.has(collection.name))
  const dbLabel =
    schema.dbType === 'mongodb' ? 'MongoDB collection and fields' : 'PostgreSQL table and columns'
  const relationText = selectedRelations.length
    ? selectedRelations
        .map((relation) => {
          const left = relation.fromField ? `${relation.from}.${relation.fromField}` : relation.from
          const right = relation.toField ? `${relation.to}.${relation.toField}` : relation.to
          return `- ${left} -> ${right}; kind=${relation.kind}; confidence=${String(Math.round(relation.confidence * 100))}%${relation.reason ? `; reason=${relation.reason}` : ''}`
        })
        .join('\n')
    : 'No relationships were discovered for this entity.'

  return `You are a senior software architect explaining an existing ERP data model to a developer.

Analyze the selected ${dbLabel} using metadata only. Do not invent application code, business rules, or relationships. Do not generate SQL, migrations, or database modifications. Separate confirmed schema facts from cautious interpretations.

SELECTED ENTITY: ${selectedName}
${selected ? formatCollection(selected) : 'The selected entity was not found.'}

RELATED ENTITIES:
${related.length ? related.map(formatCollection).join('\n\n') : 'None discovered.'}

DISCOVERED RELATIONSHIPS:
${relationText}

Return ONLY valid JSON with this exact shape:
{
  "entityName": "selected table or collection",
  "summary": "plain-language purpose of this entity based on its fields and relationships",
  "columns": [{"name":"existing field","type":"existing type","nullable":true,"role":"identifier|foreign key|status|measure|timestamp|attribute|unknown","meaning":"short explanation","confidence":"high|medium|low"}],
  "relationships": [{"direction":"incoming|outgoing|inferred","relatedEntity":"existing entity","via":"existing fields or relationship description","kind":"foreign_key|inferred|unknown","confidence":"high|medium|low","explanation":"what this relationship means for a developer"}],
  "relatedEntities": ["existing related entity names"],
  "usageHints": ["safe implementation or querying guidance"],
  "risks": ["unknowns, ambiguity, or data-model risks"],
  "confidence": "high|medium|low",
  "evidence": ["short facts from the schema supporting the explanation"]
}

Rules:
- Include every selected-entity field when possible, but keep explanations short.
- Use only fields and entity names present in the supplied metadata.
- Treat inferred relationships as uncertain and explain that they need verification.
- Keep the response concise: maximum 24 columns, 10 relationships, 6 usage hints, 5 risks, and 8 evidence items.
- If the meaning of a field is unclear, say that it is unclear instead of guessing.`
}

export function parseSchemaExplanation(text: string): SchemaExplanation | null {
  try {
    const clean = text.replace(/```json|```/g, '').trim()
    const parsed = JSON.parse(clean) as Partial<SchemaExplanation>
    if (
      typeof parsed.entityName !== 'string' ||
      typeof parsed.summary !== 'string' ||
      !Array.isArray(parsed.columns) ||
      !Array.isArray(parsed.relationships) ||
      !Array.isArray(parsed.relatedEntities) ||
      !Array.isArray(parsed.usageHints) ||
      !Array.isArray(parsed.risks) ||
      !Array.isArray(parsed.evidence)
    )
      return null

    const confidence = (value: unknown): SchemaExplanation['confidence'] =>
      value === 'high' || value === 'medium' ? value : 'low'
    const strings = (values: unknown[], max: number): string[] =>
      values
        .filter((value): value is string => typeof value === 'string')
        .map((value) => value.trim())
        .filter(Boolean)
        .slice(0, max)

    const columns = (parsed.columns as unknown[])
      .filter(
        (column): column is Record<string, unknown> =>
          typeof column === 'object' && column !== null && !Array.isArray(column),
      )
      .map(
        (column): SchemaExplanationColumn => ({
          name: typeof column['name'] === 'string' ? column['name'] : 'Unknown field',
          type: typeof column['type'] === 'string' ? column['type'] : 'unknown',
          nullable: column['nullable'] === true,
          role: typeof column['role'] === 'string' ? column['role'] : 'unknown',
          meaning:
            typeof column['meaning'] === 'string'
              ? column['meaning']
              : 'Meaning is unclear from metadata.',
          confidence: confidence(column['confidence']),
        }),
      )
      .slice(0, 24)

    const relationships = (parsed.relationships as unknown[])
      .filter(
        (relationship): relationship is Record<string, unknown> =>
          typeof relationship === 'object' && relationship !== null && !Array.isArray(relationship),
      )
      .map(
        (relationship): SchemaExplanationRelationship => ({
          direction:
            relationship['direction'] === 'incoming' || relationship['direction'] === 'outgoing'
              ? relationship['direction']
              : 'inferred',
          relatedEntity:
            typeof relationship['relatedEntity'] === 'string'
              ? relationship['relatedEntity']
              : 'Unknown entity',
          via:
            typeof relationship['via'] === 'string'
              ? relationship['via']
              : 'Relationship details unavailable',
          kind:
            relationship['kind'] === 'foreign_key' || relationship['kind'] === 'inferred'
              ? relationship['kind']
              : 'unknown',
          confidence: confidence(relationship['confidence']),
          explanation:
            typeof relationship['explanation'] === 'string'
              ? relationship['explanation']
              : 'Relationship meaning is unclear from metadata.',
        }),
      )
      .slice(0, 10)

    return {
      entityName: parsed.entityName.trim(),
      summary: parsed.summary.trim(),
      columns,
      relationships,
      relatedEntities: strings(parsed.relatedEntities, 10),
      usageHints: strings(parsed.usageHints, 6),
      risks: strings(parsed.risks, 5),
      confidence: confidence(parsed.confidence),
      evidence: strings(parsed.evidence, 8),
    }
  } catch {
    return null
  }
}
