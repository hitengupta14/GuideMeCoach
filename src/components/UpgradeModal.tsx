'use client'

import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { XMarkIcon, SparklesIcon } from '@heroicons/react/24/outline'

interface UpgradeModalProps {
  isOpen: boolean
  onClose: () => void
  feature: 'planner' | 'chat' | 'insights' | 'edits'
  title?: string
  message?: string
}

const FEATURE_MESSAGES = {
  planner: {
    title: 'Unlock AI Workout Planner',
    message:
      'Create personalized workout plans tailored to your goals, experience level, and equipment.',
  },
  chat: {
    title: 'Unlock AI Chat Support',
    message:
      'Get instant answers about exercise form, alternatives, and fitness guidance.',
  },
  insights: {
    title: 'Unlock AI Weekly Insights',
    message: 'Receive personalized progress reports and actionable recommendations every week.',
  },
  edits: {
    title: 'Unlock AI Plan Edits',
    message:
      'Modify your workout plans with AI assistance based on your progress and feedback.',
  },
}

export default function UpgradeModal({
  isOpen,
  onClose,
  feature,
  title,
  message,
}: UpgradeModalProps) {
  if (!isOpen) return null

  const featureInfo = FEATURE_MESSAGES[feature]
  const displayTitle = title || featureInfo.title
  const displayMessage = message || featureInfo.message

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-surface rounded-xl shadow-xl max-w-md w-full overflow-hidden">
        {/* Close Button */}
        <div className="flex justify-end p-4 border-b border-line">
          <button
            onClick={onClose}
            className="text-muted hover:text-fg transition-colors"
          >
            <XMarkIcon className="w-6 h-6" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6">
          {/* Icon */}
          <div className="mb-4 flex justify-center">
            <div className="bg-info/10 p-4 rounded-full">
              <SparklesIcon className="w-8 h-8 text-info" />
            </div>
          </div>

          {/* Title & Message */}
          <h2 className="text-2xl font-bold text-fg text-center mb-2">
            {displayTitle}
          </h2>
          <p className="text-muted text-center mb-6">{displayMessage}</p>

          {/* Premium Benefits */}
          <div className="bg-info/10 rounded-lg p-4 mb-6">
            <p className="font-semibold text-fg mb-3">With Premium:</p>
            <ul className="space-y-2 text-sm text-fg">
              <li>AI Workout Planner (2/month)</li>
              <li>AI Chat Support (25 messages/month)</li>
              <li>Weekly AI Insights</li>
              <li>Plan Edits (3/month)</li>
            </ul>
          </div>

          {/* Pricing */}
          <div className="mb-6 text-center">
            <p className="text-muted mb-2">Starting at</p>
            <p className="text-3xl font-bold text-fg">
              ₹299<span className="text-lg text-muted">/month</span>
            </p>
            <p className="text-sm text-muted mt-1">
              One payment, no automatic renewal
            </p>
          </div>

          {/* Buttons */}
          <div className="space-y-3">
            <Link
              href="/pricing"
              onClick={onClose}
              className="block w-full bg-action-fill text-on-action font-semibold py-3 rounded-lg hover:bg-action-fill/90 transition-colors text-center"
            >
              Upgrade to Premium
            </Link>
            <button
              onClick={onClose}
              className="w-full bg-raised text-fg font-semibold py-3 rounded-lg hover:bg-line transition-colors"
            >
              Continue as Free User
            </button>
          </div>

          {/* Trust Badges */}
          <div className="mt-6 pt-6 border-t border-line text-center text-xs text-muted">
            <p>Secure payment •  Privacy protected •  30-day money-back guarantee</p>
          </div>
        </div>
      </div>
    </div>
  )
}
