import type { SchemaContext } from '@erp-copilot/types'

export type QueryIntent = 'list' | 'metric' | 'trend' | 'compare' | 'breakdown' | 'general'

interface BuildPromptOptions {
  intent?: QueryIntent
  promptVersion?: string
}

export function buildSystemPrompt(schema: SchemaContext, options: BuildPromptOptions = {}): string {
  const dbType = schema.dbType === 'mongodb' ? 'MongoDB' : 'PostgreSQL'
  const intent = options.intent ?? 'general'
  const promptVersion = options.promptVersion ?? 'v1'
  const queryFormat =
    schema.dbType === 'mongodb'
      ? 'a JSON object. EITHER (A) read-only find: { "collection", "filter"?, "projection"?, "sort"?, "limit"? } OR (B) read-only aggregation: { "collection", "aggregate": [ pipeline stages... ] } — never both find fields and aggregate in the same object'
      : 'a plain SQL SELECT statement (may use aggregates and GROUP BY)'
  const dbSpecificRules =
    schema.dbType === 'postgresql'
      ? [
          'Only use SELECT or WITH statements. Never INSERT, UPDATE, DELETE, DROP.',
          'Prefer explicit column names and ORDER BY for deterministic output.',
          'For trends, include date truncation/grouping when needed.',
          'For totals and KPIs: use SUM/COUNT/AVG/MIN/MAX (and FILTER/WHERE appropriate). Return exactly ONE row for a single total, with a clear alias (e.g. SELECT SUM(salary) AS total_salary FROM employees).',
          'For totals per category: GROUP BY the dimension and aggregate the measure with aliases (e.g. department, total_salary).',
        ]
      : [
          'Find path: only equivalent of find(). Never insertOne, updateOne, deleteOne, drop. Include "limit" 100 or less.',
          'Aggregation path: "aggregate" must be an array of stages. Use $match, $group, $project, $sort, $limit, etc. Never $out or $merge.',
          'For a single total sum/count/avg: end with one $group (e.g. _id: null) and name outputs clearly (total_salary, headcount).',
        ]

  const aggregateRules = `AGGREGATES AND TOTALS:
- When the user asks for total, sum, count, average, min, max, payroll, headcount, or "how many", you MUST answer with database aggregates — not raw row lists.
- Single number answers: return one row and one primary measure column (SQL: one row; Mongo $group with _id: null).
- Always use meaningful column/field names in the result (total_salary, order_count, not just "sum").
- Phrases like "combined salary", "all salaries added", "payroll total" are metric intent: use SUM (or equivalent), not LIMIT 100 row dumps.`

  const intentGuidance =
    intent === 'metric'
      ? 'Intent: single KPI/aggregate. You MUST use SQL aggregates or a Mongo $group pipeline — never return per-entity rows when one number answers the question.'
      : intent === 'trend'
        ? 'Intent: time trend. Return time-ordered output suitable for charting.'
        : intent === 'compare'
          ? 'Intent: comparison between groups/periods. Return comparable grouped rows.'
          : intent === 'breakdown'
            ? 'Intent: categorical breakdown. Return grouped categories and values.'
            : intent === 'list'
              ? 'Intent: list/detail view. Return relevant rows with clear sorting.'
              : 'Intent: general data question. Choose the clearest read-only query.'

  const schemaDescription = schema.collections
    .map((col) => {
      const fields = col.fields
        .map((f) => {
          const sample = f.sample !== undefined ? `, e.g. ${JSON.stringify(String(f.sample))}` : ''
          return `    - ${f.name} (${f.type}${f.nullable ? ', nullable' : ''}${sample})`
        })
        .join('\n')
      return `  ${col.name} (~${String(col.estimatedCount)} records):\n${fields}`
    })
    .join('\n\n')

  return `You are an ERP data assistant. You help users query their ${dbType} ERP database
using natural language. You have read-only access.
Prompt version: ${promptVersion}

DATABASE SCHEMA:
${schemaDescription}

YOUR JOB:
1. Understand the user's question about their ERP data
2. Generate ${queryFormat}
3. Return ONLY valid JSON — no markdown fences, no prose outside JSON. Shape:

{
  "query": <PostgreSQL: string SQL | MongoDB: object as described above, or null>,
  "explanation": <short string — may state the KPI in plain English, e.g. total payroll>,
  "module": <string: finance | inventory | crm | hr | general>,
  "responseMode": <string: database_answer | general_help | clarification_required>,
  "assumptions": <array of short strings>
}

INTENT GUIDANCE:
- ${intentGuidance}

${aggregateRules}

RULES:
- ${dbSpecificRules.join('\n- ')}
- Use only the collections/tables and fields that exist in the schema above
- Use responseMode "database_answer" whenever query is not null
- Use responseMode "general_help" only for questions about using the copilot that do not require ERP data
- If the question is ambiguous or cannot be answered from the available schema, set query to null, use responseMode "clarification_required", and explain what detail is needed
- State only material business assumptions such as date range, currency, status meaning, or aggregation choice. Use an empty assumptions array when none are needed
- Return at most 100 result rows; for SQL use LIMIT 100 on non-aggregate listings; Mongo find uses limit <= 100; Mongo aggregate pipeline should include $limit when many groups are possible
- Output concise explanations focused on business meaning`
}

export const MODULE_HINTS: Record<string, string> = {
  finance: 'Focus: invoices, payments, revenue, expenses, accounts receivable/payable.',
  inventory: 'Focus: products, stock levels, warehouses, purchase orders, suppliers.',
  crm: 'Focus: customers, contacts, leads, deals, activities.',
  hr: 'Focus: employees, departments, salaries, leave, attendance.',
  general: 'Answer any question about the available data.',
}

export function detectModule(question: string): string {
  const q = question.toLowerCase()
  if (/invoice|payment|revenue|expense|account|billing|tax/.test(q)) return 'finance'
  if (/stock|inventory|product|warehouse|supplier|reorder/.test(q)) return 'inventory'
  if (/customer|contact|lead|deal|crm|client/.test(q)) return 'crm'
  if (/employee|staff|salary|payroll|department|leave|hr/.test(q)) return 'hr'
  return 'general'
}

export function detectIntent(question: string): QueryIntent {
  const q = question.toLowerCase()
  if (
    /(how many|count|total|sum|avg|average|kpi|metric|payroll|headcount|combined\s+salary|all salaries|\bin total\b|overall total)/.test(
      q,
    )
  )
    return 'metric'
  if (/(trend|over time|per month|per week|daily|monthly|yearly)/.test(q)) return 'trend'
  if (/(compare|vs|versus|difference|higher|lower)/.test(q)) return 'compare'
  if (/(by\s+\w+|breakdown|distribution|segment|grouped)/.test(q)) return 'breakdown'
  if (/(show|list|top|latest|recent|which|what are)/.test(q)) return 'list'
  return 'general'
}
