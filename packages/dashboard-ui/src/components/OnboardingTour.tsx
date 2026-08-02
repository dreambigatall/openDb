import { useState, useEffect } from 'react'

interface TourStep {
  target: string
  title: string
  content: string
  position: 'top' | 'bottom' | 'left' | 'right'
}

const tourSteps: TourStep[] = [
  {
    target: '[data-tour="ask"]',
    title: 'Ask Anything',
    content:
      'Type your question in natural language. The AI will understand and fetch the data you need.',
    position: 'bottom',
  },
  {
    target: '[data-tour="copilot"]',
    title: 'AI Copilot',
    content: 'Open the chat panel to have conversations and build visualizations.',
    position: 'left',
  },
  {
    target: '[data-tour="widgets"]',
    title: 'Your Dashboard',
    content: 'Add widgets to create your personalized dashboard with charts and tables.',
    position: 'top',
  },
  {
    target: '[data-tour="share"]',
    title: 'Share & Export',
    content: 'Export your dashboard or share it with your team.',
    position: 'bottom',
  },
]

export function OnboardingTour() {
  const [step, setStep] = useState(0)
  const [showTour, setShowTour] = useState(false)

  useEffect(() => {
    const hasSeenTour = localStorage.getItem('has-seen-tour')
    if (!hasSeenTour) {
      setTimeout(() => {
        setShowTour(true)
      }, 1000)
    }
  }, [])

  const handleNext = () => {
    if (step < tourSteps.length - 1) {
      setStep(step + 1)
    } else {
      localStorage.setItem('has-seen-tour', 'true')
      setShowTour(false)
    }
  }

  const handleSkip = () => {
    localStorage.setItem('has-seen-tour', 'true')
    setShowTour(false)
  }

  if (!showTour) return null

  return (
    <div className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center">
      <div className="bg-white rounded-xl shadow-2xl p-6 max-w-sm">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-brand-500 text-white text-sm flex items-center justify-center">
              {step + 1}
            </span>
            <span className="text-xs text-gray-500">
              Step {step + 1} of {tourSteps.length}
            </span>
          </div>
          <button onClick={handleSkip} className="text-xs text-gray-400 hover:text-gray-600">
            Skip
          </button>
        </div>

        {tourSteps[step] && (
          <>
            <h3 className="text-lg font-semibold text-gray-900 mb-2">{tourSteps[step].title}</h3>
            <p className="text-sm text-gray-600 mb-6">{tourSteps[step].content}</p>
          </>
        )}

        <div className="flex justify-between">
          {step > 0 && (
            <button
              onClick={() => {
                setStep(step - 1)
              }}
              className="text-sm text-gray-600 hover:text-gray-800"
            >
              Back
            </button>
          )}
          <button
            onClick={handleNext}
            className="px-4 py-2 bg-brand-500 text-white text-sm font-medium rounded-lg
              hover:bg-brand-600 transition-colors ml-auto"
          >
            {step === tourSteps.length - 1 ? 'Get Started' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  )
}

export function useOnboarding() {
  const [showTour, setShowTour] = useState(false)

  const startTour = () => {
    localStorage.removeItem('has-seen-tour')
    setShowTour(true)
  }

  return { showTour, startTour, OnboardingTour: showTour ? <OnboardingTour /> : null }
}
