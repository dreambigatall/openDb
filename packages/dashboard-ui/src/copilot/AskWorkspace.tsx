import { ChatInput } from './ChatInput.js'
import { MessageList } from './MessageList.js'
import { useCopilot } from './CopilotContext.js'
import { useDashboard } from '../DashboardContext.js'
import { getSavedResult } from './saveResult.js'

export function AskWorkspace() {
  const { clearChat } = useCopilot()
  const { addResultWidget } = useDashboard()

  return (
    <div className="mx-auto flex h-full w-full max-w-5xl flex-col p-4 md:p-6">
      <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-950">
        <header className="flex items-start justify-between gap-4 border-b border-gray-200 px-5 py-4 dark:border-gray-800">
          <div>
            <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">
              Ask your ERP data
            </h2>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              Read-only queries • Results, assumptions, and the executed query stay visible
            </p>
          </div>
          <button
            type="button"
            onClick={clearChat}
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:hover:bg-gray-900 dark:hover:text-gray-200"
          >
            Clear chat
          </button>
        </header>

        <MessageList
          onPinToDashboard={(message) => {
            const saved = getSavedResult(message)
            if (saved) addResultWidget(saved.result, saved.type, saved.title)
          }}
        />
        <ChatInput />
      </section>
    </div>
  )
}
