import { useEffect, useMemo, useState } from 'react'
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  useEdgesState,
  useNodesState,
  type Edge,
  type Node,
  type NodeMouseHandler,
} from 'reactflow'
import ELK from 'elkjs/lib/elk.bundled.js'
import type { SchemaGraph, RelationEdge } from '@erp-copilot/types'
import { getApiBaseUrl } from '../apiBaseUrl.js'
import { SchemaAiExplanation } from './SchemaAiExplanation.js'

type Selected = {
  collectionName: string
  fields: { name: string; type: string; nullable: boolean }[]
  incoming: RelationEdge[]
  outgoing: RelationEdge[]
} | null

function edgeLabel(e: RelationEdge): string {
  const mapping =
    e.fromField && e.toField ? `${e.fromField} -> ${e.toField}` : e.fromField ? e.fromField : ''
  if (e.kind === 'foreign_key') return mapping
  const pct = Math.round(e.confidence * 100)
  const suffix = mapping ? ` (${pct}%)` : `${pct}%`
  return `${mapping}${suffix}`.trim()
}

function buildFlow(graph: SchemaGraph): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = graph.schema.collections.map((c) => ({
    id: c.name,
    data: { label: c.name, fields: c.fields },
    position: { x: 0, y: 0 },
    style: {
      borderRadius: 10,
      border: '1px solid rgba(148, 163, 184, 0.65)',
      background: 'rgba(255,255,255,0.95)',
      padding: 10,
      width: 260,
    },
  }))

  const edges: Edge[] = graph.relations.map((r, i) => ({
    id: `${r.from}:${r.fromField ?? ''}->${r.to}:${r.toField ?? ''}#${String(i)}`,
    source: r.from,
    target: r.to,
    label: edgeLabel(r),
    animated: r.kind === 'inferred',
    style:
      r.kind === 'foreign_key'
        ? { strokeWidth: 2, stroke: '#2563eb' }
        : { strokeWidth: 2, stroke: '#64748b', strokeDasharray: '6 4' },
    labelStyle:
      r.kind === 'foreign_key'
        ? { fill: '#1d4ed8', fontSize: 12 }
        : { fill: '#475569', fontSize: 12 },
  }))

  return { nodes, edges }
}

async function layoutWithElk(nodes: Node[], edges: Edge[]): Promise<Node[]> {
  const elk = new ELK()
  const graph = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.spacing.nodeNode': '40',
      'elk.layered.spacing.nodeNodeBetweenLayers': '80',
    },
    children: nodes.map((n) => ({
      id: n.id,
      width: typeof n.style?.width === 'number' ? n.style.width : 260,
      height: 120,
    })),
    edges: edges.map((e) => ({
      id: e.id,
      sources: [e.source],
      targets: [e.target],
    })),
  }

  const res = await elk.layout(graph)
  const byId = new Map((res.children ?? []).map((c) => [c.id, c] as const))

  return nodes.map((n) => {
    const laid = byId.get(n.id)
    const x = laid?.x ?? 0
    const y = laid?.y ?? 0
    return { ...n, position: { x, y } }
  })
}

export function SchemaCanvas() {
  const [graph, setGraph] = useState<SchemaGraph | null>(null)
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)

    const url = `${getApiBaseUrl()}/api/schema-graph`
    void fetch(url, { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(`Failed to load schema graph (${r.status})`)
        return (await r.json()) as SchemaGraph
      })
      .then(async (payload) => {
        if (controller.signal.aborted) return
        setGraph(payload)
        const flow = buildFlow(payload)
        const laid = await layoutWithElk(flow.nodes, flow.edges)
        controller.signal.throwIfAborted()
        setNodes(laid)
        setEdges(flow.edges)
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return
        setError(e instanceof Error ? e.message : String(e))
      })
      .finally(() => {
        if (controller.signal.aborted) return
        setLoading(false)
      })

    return () => {
      controller.abort()
    }
  }, [])

  const selected: Selected = useMemo(() => {
    if (!graph || !selectedId) return null
    const col = graph.schema.collections.find((c) => c.name === selectedId)
    if (!col) return null
    const incoming = graph.relations.filter((r) => r.to === selectedId)
    const outgoing = graph.relations.filter((r) => r.from === selectedId)
    return {
      collectionName: col.name,
      fields: col.fields.map((f) => ({ name: f.name, type: f.type, nullable: f.nullable })),
      incoming,
      outgoing,
    }
  }, [graph, selectedId])

  const onNodeClick: NodeMouseHandler = (_evt, node) => {
    setSelectedId(node.id)
  }

  const filteredNodeIds = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q || !graph) return new Set<string>()
    const matches = graph.schema.collections
      .filter((c) => c.name.toLowerCase().includes(q))
      .map((c) => c.name)
    return new Set(matches)
  }, [graph, query])

  const styledNodes = useMemo(() => {
    if (!query.trim() || filteredNodeIds.size === 0) return nodes
    return nodes.map((n) => {
      const isMatch = filteredNodeIds.has(n.id)
      return {
        ...n,
        style: {
          ...(n.style ?? {}),
          border: isMatch ? '2px solid rgba(34, 197, 94, 0.9)' : n.style?.border,
          opacity: isMatch ? 1 : 0.35,
        },
      }
    })
  }, [nodes, query, filteredNodeIds])

  return (
    <div className="h-full min-h-[70vh] flex gap-4">
      <div className="flex-1 min-w-0 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800 flex items-center gap-3">
          <div className="min-w-0">
            <div className="text-sm font-medium text-gray-900 dark:text-gray-100">Schema</div>
            <div className="text-xs text-gray-500 dark:text-gray-400">
              {graph ? `${graph.schema.dbType} - ${graph.schema.dbName}` : 'Loading...'}
            </div>
          </div>
          <div className="flex-1" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
            }}
            placeholder="Search collection..."
            className="w-64 max-w-[50vw] px-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950"
          />
        </div>

        {loading ? (
          <div className="p-6 text-sm text-gray-500 dark:text-gray-400">
            Loading schema graph...
          </div>
        ) : error ? (
          <div className="p-6 text-sm text-red-600">Error: {error}</div>
        ) : (
          <div className="h-[calc(100%-52px)]">
            <ReactFlow
              nodes={styledNodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onNodeClick={onNodeClick}
              fitView
              minZoom={0.1}
              panOnDrag
              zoomOnScroll
            >
              <MiniMap />
              <Controls />
              <Background gap={18} size={1} />
            </ReactFlow>
          </div>
        )}
      </div>

      <aside className="w-80 shrink-0 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 overflow-auto">
        <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between gap-2">
          <div className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
            {selected ? selected.collectionName : 'Inspector'}
          </div>
          {selected && (
            <button
              type="button"
              onClick={() => {
                setSelectedId(null)
              }}
              className="text-xs px-2 py-1 rounded-md border border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-900"
            >
              Clear
            </button>
          )}
        </div>

        {!selected ? (
          <div className="p-4 text-sm text-gray-500 dark:text-gray-400">
            Click a collection/table to inspect fields and relationships.
          </div>
        ) : (
          <div className="p-4 space-y-4 text-sm">
            <div>
              <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-2">
                Fields ({selected.fields.length})
              </div>
              <div className="space-y-1 max-h-64 overflow-auto pr-1">
                {selected.fields.map((f) => (
                  <div
                    key={f.name}
                    className="flex items-center justify-between gap-2 px-2 py-1 rounded-md border border-gray-100 dark:border-gray-900"
                  >
                    <div className="truncate font-mono text-xs">{f.name}</div>
                    <div className="shrink-0 text-[11px] text-gray-500 dark:text-gray-400">
                      {f.type}
                      {f.nullable ? ' - nullable' : ''}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-2">
                  Incoming ({selected.incoming.length})
                </div>
                <div className="space-y-1">
                  {selected.incoming.slice(0, 6).map((r, i) => (
                    <div
                      key={`${r.from}-${r.fromField ?? ''}-${String(i)}`}
                      className="text-xs text-gray-700 dark:text-gray-200"
                    >
                      <span className="font-mono">{r.from}</span>
                      {r.fromField ? <span className="text-gray-400">.{r.fromField}</span> : null}
                    </div>
                  ))}
                  {selected.incoming.length > 6 && (
                    <div className="text-xs text-gray-400">...and more</div>
                  )}
                </div>
              </div>
              <div>
                <div className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-2">
                  Outgoing ({selected.outgoing.length})
                </div>
                <div className="space-y-1">
                  {selected.outgoing.slice(0, 6).map((r, i) => (
                    <div
                      key={`${r.to}-${r.toField ?? ''}-${String(i)}`}
                      className="text-xs text-gray-700 dark:text-gray-200"
                    >
                      <span className="font-mono">{r.to}</span>
                      {r.toField ? <span className="text-gray-400">.{r.toField}</span> : null}
                    </div>
                  ))}
                  {selected.outgoing.length > 6 && (
                    <div className="text-xs text-gray-400">...and more</div>
                  )}
                </div>
              </div>
            </div>
            <SchemaAiExplanation entityName={selected.collectionName} />
          </div>
        )}
      </aside>
    </div>
  )
}
