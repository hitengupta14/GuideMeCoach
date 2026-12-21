'use client'

import { useState } from 'react'
import { cn } from '@/lib/cn'

type Region = 'india' | 'international'

interface PricingRegionSelectorProps {
  defaultRegion?: Region
  onRegionChange?: (region: Region) => void
  className?: string
}

const OPTIONS: Array<{ value: Region; label: string; prices: string }> = [
  { value: 'india', label: 'India', prices: '₹299 a month or ₹2,499 a year' },
  { value: 'international', label: 'Outside India', prices: '$5 a month or $49 a year' },
]

/** Preview prices for a region. The price charged is still decided on the server at checkout. */
export function PricingRegionSelector({ defaultRegion = 'india', onRegionChange, className }: PricingRegionSelectorProps) {
  const [selectedRegion, setSelectedRegion] = useState<Region>(defaultRegion)

  const handleChange = (region: Region) => {
    setSelectedRegion(region)
    onRegionChange?.(region)
  }

  return (
    <fieldset className={cn('space-y-3', className)}>
      <legend className="mb-2 font-semibold text-fg">Show prices for</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {OPTIONS.map((option) => (
          <label
            key={option.value}
            className={cn(
              'flex cursor-pointer items-start gap-3 rounded-panel border p-4 transition-colors duration-feedback',
              selectedRegion === option.value ? 'border-action bg-raised' : 'border-line bg-surface hover:bg-raised'
            )}
          >
            <input
              type="radio"
              name="pricing-region"
              value={option.value}
              checked={selectedRegion === option.value}
              onChange={() => handleChange(option.value)}
              className="mt-1 h-5 w-5 accent-[rgb(var(--c-action-fill))]"
            />
            <span>
              <span className="block font-semibold text-fg">{option.label}</span>
              <span className="block text-sm text-muted">{option.prices}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="text-sm text-muted">
        This only changes the prices shown here. At checkout the price follows the country of your internet connection, and Razorpay
        charges in rupees. Outside India, your bank converts the rupee amount.
      </p>
    </fieldset>
  )
}
