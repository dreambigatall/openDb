import {
  useState,
  useEffect,
  useRef,
  type KeyboardEvent,
  type ChangeEvent,
  type PointerEvent,
} from 'react'
import { useCopilot } from './CopilotContext.js'
import { QuestionBuilder } from '../components/QuestionBuilder.js'
import { getApiBaseUrl } from '../apiBaseUrl.js'

interface Suggestion {
  question: string
  category: string
  description: string
}

export function ChatInput() {
  const { sendMessage, isStreaming } = useCopilot()
  const [input, setInput] = useState('')
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [loadingSuggestions, setLoadingSuggestions] = useState(false)
  const [showQuickActions, setShowQuickActions] = useState(true)
  const [showBuilder, setShowBuilder] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // Fetch suggestions on mount
  useEffect(() => {
    const fetchSuggestions = async () => {
      setLoadingSuggestions(true)
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/suggestions`)
        if (!res.ok) return
        const json = (await res.json()) as { suggestions?: Suggestion[] }
        setSuggestions(json.suggestions || [])
      } catch {
        // Silent fail
      } finally {
        setLoadingSuggestions(false)
      }
    }
    void fetchSuggestions()
  }, [])

  const handleSend = (question?: string) => {
    const text = question || input.trim()
    if (!text || isStreaming) return

    setInput('')
    setShowSuggestions(false)
    setShowQuickActions(false)
    void sendMessage(text)
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const handleInputChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value)
    if (e.target.value.length > 0) {
      setShowSuggestions(false)
      setShowQuickActions(false)
    } else {
      setShowSuggestions(suggestions.length > 0)
    }
  }

  const handleSuggestionClick = (question: string) => {
    setInput(question)
    setShowSuggestions(false)
    setShowQuickActions(false)
    textareaRef.current?.focus()
  }

  // Commit the selection before the textarea blur can hide/unmount the list.
  // Keep onClick as the keyboard-accessible fallback for focused buttons.
  const handleSuggestionPointerDown = (
    event: PointerEvent<HTMLButtonElement>,
    question: string,
  ) => {
    event.preventDefault()
    handleSuggestionClick(question)
  }

  // Group suggestions by category
  const groupedSuggestions = suggestions.reduce<Record<string, Suggestion[]>>((acc, s) => {
    const cat = s.category || 'General'
    if (!acc[cat]) acc[cat] = []
    acc[cat].push(s)
    return acc
  }, {})

  const categoryColors: Record<string, string> = {
    Finance: 'bg-emerald-100 text-emerald-700',
    Inventory: 'bg-amber-100 text-amber-700',
    CRM: 'bg-blue-100 text-blue-700',
    HR: 'bg-purple-100 text-purple-700',
    General: 'bg-gray-100 text-gray-700',
  }

  return (
    <div className="border-t border-gray-200 dark:border-gray-800 px-3 py-3 bg-white dark:bg-gray-950">
      {/* Quick Action Buttons */}
      {showQuickActions && suggestions.length > 0 && !input && (
        <div className="mb-3">
          <p className="text-[10px] text-gray-400 mb-2">Try asking:</p>
          <div className="flex flex-wrap gap-1.5">
            {suggestions.slice(0, 6).map((s, i) => (
              <button
                key={i}
                type="button"
                onPointerDown={(event) => {
                  handleSuggestionPointerDown(event, s.question)
                }}
                onClick={() => {
                  handleSuggestionClick(s.question)
                }}
                className="text-[11px] px-2 py-1 rounded-md bg-gray-100 text-gray-600
                  hover:bg-brand-50 hover:text-brand-600 transition-colors border border-gray-200
                  hover:border-brand-200 text-left truncate max-w-[180px]"
                title={s.description}
              >
                {s.question.length > 40 ? s.question.slice(0, 40) + '...' : s.question}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Suggestions Dropdown */}
      {showSuggestions && Object.keys(groupedSuggestions).length > 0 && (
        <div className="mb-3 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg max-h-48 overflow-y-auto">
          {Object.entries(groupedSuggestions).map(([category, items]) => (
            <div key={category}>
              <div className="px-3 py-1.5 bg-gray-50 dark:bg-gray-800/80 border-b border-gray-100 dark:border-gray-700 flex items-center gap-2">
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded ${categoryColors[category] || 'bg-gray-100 text-gray-600'}`}
                >
                  {category}
                </span>
              </div>
              {items.slice(0, 5).map((s, i) => (
                <button
                  key={i}
                  type="button"
                  onPointerDown={(event) => {
                    handleSuggestionPointerDown(event, s.question)
                  }}
                  onClick={() => {
                    handleSuggestionClick(s.question)
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-gray-50 dark:hover:bg-gray-800 text-sm text-gray-700 dark:text-gray-200
                    border-b border-gray-50 dark:border-gray-800 last:border-b-0 transition-colors"
                >
                  <span className="font-medium">{s.question}</span>
                  <span className="text-xs text-gray-400 ml-2">{s.description}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}

      {/* Input Area */}
      <div
        className="flex items-end gap-2 bg-gray-50 dark:bg-gray-900 rounded-xl
        border border-gray-200 dark:border-gray-700 px-3 py-2 focus-within:border-brand-300 focus-within:ring-1
        focus-within:ring-brand-100 dark:focus-within:ring-brand-900/40 transition-colors"
      >
        <textarea
          ref={textareaRef}
          value={input}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (!input && suggestions.length > 0) {
              setShowSuggestions(true)
            }
          }}
          onBlur={() => {
            // Delay to allow click on suggestion
            setTimeout(() => {
              setShowSuggestions(false)
            }, 200)
          }}
          placeholder={
            loadingSuggestions ? 'Loading suggestions...' : 'Ask a question about your data...'
          }
          disabled={isStreaming}
          rows={1}
          className="flex-1 bg-transparent text-sm text-gray-900 dark:text-gray-100
            placeholder-gray-400 dark:placeholder-gray-500 resize-none focus:outline-none
            max-h-28 disabled:opacity-50"
          style={{ minHeight: '20px' }}
        />
        <button
          onClick={() => {
            handleSend()
          }}
          disabled={!input.trim() || isStreaming}
          className="w-7 h-7 rounded-lg bg-brand-500 flex items-center
            justify-center shrink-0 disabled:opacity-40
            hover:bg-brand-700 transition-colors disabled:cursor-not-allowed"
        >
          {isStreaming ? (
            <div
              className="w-3 h-3 border-2 border-white border-t-transparent
              rounded-full animate-spin"
            />
          ) : (
            <svg width="12" height="12" viewBox="0 0 16 16" fill="white">
              <path
                d="M8 2v12M3 7l5-5 5 5"
                stroke="white"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </svg>
          )}
        </button>
      </div>
      <div className="flex items-center justify-between mt-1.5">
        <button
          onClick={() => {
            setShowBuilder(true)
          }}
          className="text-[10px] text-brand-600 hover:text-brand-800 flex items-center gap-1"
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <path d="M8 2v12M2 8h12" />
          </svg>
          Question Builder
        </button>
        <p className="text-[10px] text-gray-400">Enter to send · Shift+Enter for new line</p>
      </div>

      {/* Question Builder Modal */}
      {showBuilder && (
        <QuestionBuilder
          onSubmit={(question) => {
            setInput(question)
            setShowBuilder(false)
            setShowQuickActions(false)
            textareaRef.current?.focus()
          }}
          onClose={() => {
            setShowBuilder(false)
          }}
        />
      )}
    </div>
  )
}
