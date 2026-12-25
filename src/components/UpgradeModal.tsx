'use client'

import { Check } from 'lucide-react'
import { Button, ButtonLink, Dialog } from '@/components/ui'
import { usePlans } from '@/hooks/usePlans'
import { AI_FEATURE_LIMITS } from '@/lib/ai-quota-limits'

interface UpgradeModalProps {
  isOpen: boolean
  onClose: () => void
  feature: 'planner' | 'chat' | 'insights' | 'edits'
  title?: string
  message?: string
}

const FEATURE_MESSAGES = {
  planner: { title: 'AI workout plans are part of Premium', message: 'Get a plan built around your goals, level and equipment.' },
  chat: { title: 'The AI coach is part of Premium', message: 'Ask about form, swaps and how to fit training into your week.' },
  insights: { title: 'AI progress reviews are part of Premium', message: 'Get a review of your recent training with suggestions.' },
  edits: { title: 'AI plan changes are part of Premium', message: 'Ask the AI to adjust your plan as you progress.' },
}

const paid = AI_FEATURE_LIMITS.paid
const INCLUDED = [
  `${paid.planner} AI workout plans a month`,
  `${paid.chat} messages a month with the AI coach`,
  `${paid.insights} AI progress reviews a month`,
  `${paid.edits} AI plan changes a month`,
]

/** Shown when a free account tries a Premium feature. Prices come from the server (PAY-08). */
export default function UpgradeModal({ isOpen, onClose, feature, title, message }: UpgradeModalProps) {
  const { data } = usePlans()
  const info = FEATURE_MESSAGES[feature]
  const monthly = data?.plans.find((p) => p.type === 'premium')

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      title={title || info.title}
      description={message || info.message}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Not now
          </Button>
          <ButtonLink href="/pricing" onClick={onClose}>
            See Premium passes
          </ButtonLink>
        </>
      }
    >
      <ul className="space-y-2">
        {INCLUDED.map((item) => (
          <li key={item} className="flex items-start gap-3">
            <Check className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden="true" />
            {item}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-muted">
        {monthly ? `From ${monthly.price} for a month. ` : ''}One payment; nothing renews.
        {data ? ` ${data.refundPolicy}` : ''}
      </p>
    </Dialog>
  )
}
