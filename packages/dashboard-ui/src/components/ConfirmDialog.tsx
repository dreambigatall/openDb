import { useState } from 'react'

interface ConfirmDialogProps {
  question: string
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmDialog({ question, onConfirm, onCancel }: ConfirmDialogProps) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-200">
          <h2 className="text-lg font-semibold text-gray-900">Confirm Your Question</h2>
        </div>
        <div className="p-5">
          <p className="text-gray-700 mb-4">Is this what you want to ask?</p>
          <div className="bg-gray-50 rounded-lg p-4 mb-4">
            <p className="text-sm font-medium text-gray-900">{question}</p>
          </div>
          <p className="text-xs text-gray-500">
            The AI will analyze your question and generate a database query to fetch the results.
          </p>
        </div>
        <div className="px-5 py-4 border-t border-gray-200 flex justify-end gap-3">
          <button
            onClick={onCancel}
            className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800"
          >
            Edit
          </button>
          <button
            onClick={onConfirm}
            className="px-4 py-2 bg-brand-500 text-white text-sm font-medium rounded-lg
              hover:bg-brand-600 transition-colors"
          >
            Confirm & Ask
          </button>
        </div>
      </div>
    </div>
  )
}

interface ConfirmationState {
  question: string
  onConfirm: () => void
}

export function useConfirmation() {
  const [confirmState, setConfirmState] = useState<ConfirmationState | null>(null)

  const askConfirmation = (question: string, onConfirm: () => void) => {
    setConfirmState({ question, onConfirm })
  }

  const confirm = () => {
    confirmState?.onConfirm()
    setConfirmState(null)
  }

  const cancel = () => {
    setConfirmState(null)
  }

  return {
    confirmState,
    askConfirmation,
    confirm,
    cancel,
    ConfirmDialog: confirmState ? (
      <ConfirmDialog question={confirmState.question} onConfirm={confirm} onCancel={cancel} />
    ) : null,
  }
}
