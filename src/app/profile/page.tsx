'use client'

import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { MedicalConditionsSection } from '@/components/MedicalConditionsSection'
import { csrfFetch } from '@/lib/csrf-client'
import { AlertCircle } from 'lucide-react'
import toast from 'react-hot-toast'

interface User {
  id: string
  name: string
  email: string
  height: number | null
  weight: number | null
  age: number | null
  gender: string | null
  experienceLevel: string | null
  goals: string[] | null
  medicalConditions: string[] | null
  currentWeight: number | null
  targetWeight: number | null
}

interface CompletionStep {
  id: string
  title: string
  description: string
  completed: boolean
}

interface CompletionData {
  steps: CompletionStep[]
  completed: number
  total: number
  percentage: number
  /** True once the required basics are done (target weight is optional). */
  isComplete?: boolean
}

/** The basics that unlock the app (src/lib/profile-completion.ts), named as the form labels them. */
function missingBasics(data: Partial<User>): string[] {
  const missing: string[] = []
  if (!data.name?.trim()) missing.push('full name')
  if (!data.age) missing.push('age')
  if (!data.gender) missing.push('gender')
  if (!data.height) missing.push('height')
  if (!data.currentWeight && !data.weight) missing.push('current weight')
  if (!data.experienceLevel) missing.push('experience level')
  if (!data.goals || data.goals.length === 0) missing.push('at least one goal')
  return missing
}

const Required = () => (
  <>
    <span className="text-danger font-bold" aria-hidden="true"> *</span>
    <span className="sr-only"> (required)</span>
  </>
)

function ProfilePageContent() {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const router = useRouter()
  const searchParams = useSearchParams()
  const isOnboarding = searchParams?.get('onboarding') === '1'
  // During sign-up the form opens ready to fill in, instead of read-only behind "Edit Profile".
  const [isEditing, setIsEditing] = useState(isOnboarding)
  const [formData, setFormData] = useState<Partial<User>>({})
  const [message, setMessage] = useState('')
  const [completion, setCompletion] = useState<CompletionData | null>(null)

  const loadCompletion = async (): Promise<CompletionData | null> => {
    try {
      const res = await fetch('/api/engagement/profile-completion', { credentials: 'include' })
      if (!res.ok) return null
      const data = await res.json()
      if (data?.completion) {
        setCompletion(data.completion)
        return data.completion as CompletionData
      }
    } catch (err) {
      console.error('Failed to load profile completion:', err)
    }
    return null
  }

  useEffect(() => {
    const checkSession = async () => {
      try {
        const response = await fetch('/api/auth/session', {
          credentials: 'include',
        })

        if (!response.ok) {
          router.push('/auth/login')
          return
        }

        const data = await response.json()
        if (data.user) {
          setUser(data.user)
          setFormData(data.user)
          await loadCompletion()
        } else {
          router.push('/auth/login')
        }
      } catch (err) {
        console.error('Session check failed:', err)
        router.push('/auth/login')
      } finally {
        setLoading(false)
      }
    }

    checkSession()
  }, [router])

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target
    setFormData((prev) => ({
      ...prev,
      [name]: value === '' ? null : (name === 'height' || name === 'age' ? parseInt(value) : name === 'weight' || name === 'currentWeight' || name === 'targetWeight' ? parseFloat(value) : value),
    }))
  }

  const handleGoalsChange = (goal: string) => {
    setFormData((prev) => {
      const currentGoals = prev.goals || []
      const newGoals = currentGoals.includes(goal)
        ? currentGoals.filter(g => g !== goal)
        : [...currentGoals, goal]
      return { ...prev, goals: newGoals }
    })
  }

  const handleEdit = () => {
    setIsEditing(true)
  }

  const handleCancel = () => {
    setIsEditing(false)
    setFormData(user || {})
    setMessage('')
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return

    // Saving without the basics would look like success while the app stays locked.
    const missing = missingBasics(formData)
    if (missing.length > 0) {
      const text = `Please add your ${missing.join(', ')}.`
      setMessage(text)
      toast.error(text)
      return
    }

    try {
      const response = await csrfFetch(`/api/users/${user.id}/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      })

      if (!response.ok) throw new Error('Failed to update profile')

      const updated = await response.json()
      setUser(updated)
      setFormData(updated)
      const latest = await loadCompletion()
      setIsEditing(false)
      // During sign-up, the basics unlock the app: move on to Today instead of staying here.
      if (isOnboarding && latest?.isComplete) {
        toast.success('Profile saved. Welcome!')
        // A full load: links prefetched while the profile was incomplete still hold the
        // redirect back here, and a client navigation would follow it.
        window.location.assign('/today')
        return
      }
      setMessage('')
      // A toast, because on a phone the top of the page is out of view after saving.
      toast.success('Profile saved.')
    } catch (error) {
      setMessage('Error updating profile. Please try again.')
      toast.error('Your profile was not saved. Please try again.')
      console.error('Error updating profile:', error)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-action-fill mx-auto mb-4"></div>
          <p className="text-muted">Loading profile...</p>
        </div>
      </div>
    )
  }

  if (!user) return null

  return (
    <div className="min-h-screen py-10 px-4">
      <div className="max-w-5xl mx-auto">
        {/* Header */}
        <div className="bg-surface rounded-xl shadow-lg p-6 md:p-8 mb-8 border border-line">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h1 className="text-4xl font-bold text-fg">Profile Settings</h1>
              <p className="text-muted mt-2">Manage your fitness profile and personal information</p>
            </div>
            {!isOnboarding ? (
              <Link href="/today" className="text-action hover:text-action font-semibold hover:bg-action-fill/10 px-4 py-2 rounded-lg transition-colors">
                ← Back to Today
              </Link>
            ) : null}
          </div>
          {isOnboarding && !completion?.isComplete ? (
            <div className="rounded-lg border border-action-fill/40 bg-action-fill/10 px-4 py-3 text-sm text-action">
              Please complete the required basics to unlock the rest of the app:
              name, age, height, weight, gender, experience level, and goals.
            </div>
          ) : null}
        </div>

        {message && (
          <div className={`p-4 rounded-xl mb-6 font-medium text-lg ${message.includes('Error') || message.startsWith('Please add') ? 'bg-danger/10 text-danger border border-danger/50' : 'bg-success/10 text-success border-success/50'}`}>
            {message}
          </div>
        )}

        {completion ? (
          <div className="bg-surface rounded-xl shadow-sm p-4 mb-6 border border-line">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-fg">Profile checklist</p>
                <p className="text-xs text-muted">
                  {completion.percentage}% complete ({completion.completed}/{completion.total})
                </p>
              </div>
              {completion.completed === completion.total ? (
                <span className="text-xs font-semibold text-success bg-success/10 border border-success/50 px-2 py-1 rounded-full">
                  All set
                </span>
              ) : (
                <span className="text-xs font-semibold text-action bg-action-fill/10 border border-action-fill/40 px-2 py-1 rounded-full">
                  Finish setup
                </span>
              )}
            </div>
            {completion.completed === completion.total ? (
              <p className="mt-3 text-sm text-muted">
                Your profile is complete. You can update anything anytime.
              </p>
            ) : (
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {completion.steps
                  .filter((step) => !step.completed)
                  .map((step) => (
                    <li key={step.id} className="flex items-start gap-2 text-sm text-fg">
                      <AlertCircle className="w-4 h-4 text-caution mt-0.5" aria-hidden="true" />
                      <span>
                        <span className="font-semibold">{step.title}</span>
                        <span className="text-muted"> · {step.description}</span>
                      </span>
                    </li>
                  ))}
              </ul>
            )}
          </div>
        ) : null}

        {/* Edit Mode Toggle Button */}
        {!isEditing && (
          <div className="bg-surface rounded-xl shadow-lg p-6 mb-6 flex justify-between items-center border border-line">
            <h2 className="text-xl font-semibold text-fg">Profile Information</h2>
            <button
              type="button"
              onClick={handleEdit}
              className="px-6 py-3 text-on-action rounded-lg transition-all font-bold shadow-md hover:shadow-lg bg-action-fill hover:bg-action-fill/90"
            >
              Edit Profile
            </button>
          </div>
        )}

        {isEditing && (
          <div className="bg-caution/10 border-2 border-caution/50 rounded-xl p-4 mb-6">
            <p className="text-caution font-semibold text-lg">Edit Mode Active</p>
            <p className="text-caution text-sm mt-1">Make your changes below and click Save when you're done.</p>
          </div>
        )}

        <form onSubmit={isEditing ? handleSubmit : (e) => e.preventDefault()} className="bg-surface rounded-xl shadow-lg p-8 space-y-8 border border-line">
          {/* Basic Info */}
          <div>
            <h2 className="text-2xl font-bold text-fg mb-6 pb-4 border-b-2 border-action-fill/40">Basic Information</h2>
            <div className="grid md:grid-cols-2 gap-6">
              <div>
                <label htmlFor="profile-full-name" className="block text-sm font-semibold text-fg mb-2">Full Name<Required /></label>
                <input
                  id="profile-full-name"
                  type="text"
                  name="name"
                  value={formData.name || ''}
                  onChange={handleChange}
                  disabled={!isEditing}
                  className="w-full px-4 py-3 border-2 border-line rounded-lg disabled:bg-raised hover:border-action-fill/40 transition-colors"
                />
              </div>
              <div>
                <label htmlFor="profile-email" className="block text-sm font-semibold text-fg mb-2">Email</label>
                <input
                  id="profile-email"
                  type="email"
                  name="email"
                  value={formData.email || ''}
                  disabled
                  className="w-full px-4 py-3 border-2 border-line rounded-lg bg-raised text-muted font-medium"
                />
              </div>
              <div>
                <label htmlFor="profile-age" className="block text-sm font-semibold text-fg mb-2">Age<Required /></label>
                <input
                  id="profile-age"
                  type="number"
                  name="age"
                  value={formData.age || ''}
                  onChange={handleChange}
                  disabled={!isEditing}
                  className="w-full px-4 py-3 border-2 border-line rounded-lg disabled:bg-raised hover:border-action-fill/40 transition-colors"
                />
              </div>
              <div>
                <label htmlFor="profile-gender" className="block text-sm font-semibold text-fg mb-2">Gender<Required /></label>
                <select
                  id="profile-gender"
                  name="gender"
                  value={formData.gender || ''}
                  onChange={handleChange}
                  disabled={!isEditing}
                  className="w-full px-4 py-3 border-2 border-line rounded-lg disabled:bg-raised hover:border-action-fill/40 transition-colors"
                >
                  <option value="">Select gender</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>
          </div>

          {/* Physical Measurements */}
          <div>
            <h2 className="text-2xl font-bold text-fg mb-6 pb-4 border-b-2 border-action-fill/40">Physical Measurements</h2>
            <div className="grid md:grid-cols-2 gap-6">
              <div>
                <label htmlFor="profile-height-cm" className="block text-sm font-semibold text-fg mb-2">Height (cm)<Required /></label>
                <input
                  id="profile-height-cm"
                  type="number"
                  name="height"
                  value={formData.height || ''}
                  onChange={handleChange}
                  disabled={!isEditing}
                  className="w-full px-4 py-3 border-2 border-line rounded-lg disabled:bg-raised hover:border-action-fill/40 transition-colors"
                />
              </div>
              <div>
                <label htmlFor="profile-current-weight-kg" className="block text-sm font-semibold text-fg mb-2">
                  Current Weight (kg)<Required />
                </label>
                <input
                  id="profile-current-weight-kg"
                  type="number"
                  name="currentWeight"
                  step="0.1"
                  value={formData.currentWeight || ''}
                  onChange={handleChange}
                  disabled={!isEditing}
                  className="w-full px-4 py-3 border-2 border-line rounded-lg disabled:bg-raised hover:border-action-fill/40 transition-colors"
                  placeholder="Required for AI features"
                />
              </div>
              <div>
                <label htmlFor="profile-target-weight-kg" className="block text-sm font-semibold text-fg mb-2">Target Weight (kg)</label>
                <input
                  id="profile-target-weight-kg"
                  type="number"
                  name="targetWeight"
                  step="0.1"
                  value={formData.targetWeight || ''}
                  onChange={handleChange}
                  disabled={!isEditing}
                  className="w-full px-4 py-3 border-2 border-line rounded-lg disabled:bg-raised hover:border-action-fill/40 transition-colors"
                />
              </div>
            </div>
          </div>

          {/* Fitness Info */}
          <div>
            <h2 className="text-2xl font-bold text-fg mb-6 pb-4 border-b-2 border-action-fill/40">Fitness Information</h2>
            <div className="grid md:grid-cols-2 gap-6 mb-6">
              <div>
                <label htmlFor="profile-experience-level" className="block text-sm font-semibold text-fg mb-2">Experience Level<Required /></label>
                <select
                  id="profile-experience-level"
                  name="experienceLevel"
                  value={formData.experienceLevel || ''}
                  onChange={handleChange}
                  disabled={!isEditing}
                  className="w-full px-4 py-3 border-2 border-line rounded-lg disabled:bg-raised hover:border-action-fill/40 transition-colors"
                >
                  <option value="">Select level</option>
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
              </div>
            </div>

            {/* Fitness Goals */}
            <div>
              <p id="profile-goals" className="block text-sm font-semibold text-fg mb-4">
                Fitness Goals<Required />
                <span className="text-muted text-xs font-normal ml-2">(Select at least one)</span>
              </p>
              <div role="group" aria-labelledby="profile-goals" className="grid md:grid-cols-2 gap-3">
                {['fat_loss', 'muscle_gain', 'strength', 'endurance', 'flexibility', 'posture', 'rehab', 'general_fitness'].map((goal) => (
                  <label
                    key={goal}
                    className={`flex items-center p-4 border-2 rounded-lg cursor-pointer transition-all ${
                      (formData.goals || []).includes(goal)
                        ? 'border-action-fill bg-action-fill/10'
                        : 'border-line hover:border-action-fill/40 bg-surface'
                    } ${!isEditing ? 'opacity-60 cursor-not-allowed' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={(formData.goals || []).includes(goal)}
                      onChange={() => handleGoalsChange(goal)}
                      disabled={!isEditing}
                      className="w-5 h-5 text-action rounded disabled:opacity-50 cursor-pointer"
                    />
                    <span className="ml-3 text-sm font-semibold text-fg capitalize">
                      {goal.replace('_', ' ')}
                    </span>
                  </label>
                ))}
              </div>
              {isEditing && (!formData.goals || formData.goals.length === 0) && (
                <p className="text-danger text-sm font-medium mt-3">Please select at least one goal to use AI features</p>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          {isEditing && (
            <div className="flex gap-4 pt-6 border-t-2 border-line">
              <button
                type="submit"
                className="whitespace-nowrap px-8 py-3 text-on-action rounded-lg transition-all font-bold shadow-md hover:shadow-lg bg-action-fill hover:bg-action-fill/90"
              >
                 Save Changes
              </button>
              <button
                type="button"
                onClick={handleCancel}
                className="whitespace-nowrap px-8 py-3 bg-line text-fg rounded-lg hover:bg-line transition-all font-bold shadow-md hover:shadow-lg"
              >
                 Cancel
              </button>
            </div>
          )}
        </form>

        {/* Medical Conditions Section */}
        {user && (
          <MedicalConditionsSection
            userId={user.id}
            onSave={async (data) => {
              const response = await csrfFetch(`/api/users/${user.id}/medical-history`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data),
              })

              if (!response.ok) {
                throw new Error('Failed to save medical history')
              }

              return response.json()
            }}
          />
        )}

        {/* Danger Zone */}
        <div className="bg-surface rounded-xl shadow-lg p-8 mt-8 border-2 border-danger/50 border-l-4 border-l-danger/50">
          <h2 className="text-2xl font-bold text-danger mb-3">Danger Zone</h2>
          <p className="text-muted mb-6 font-medium">These actions cannot be undone.</p>
          <button className="px-6 py-3 bg-danger-fill text-on-danger rounded-lg hover:bg-danger-fill/90 transition-all font-bold shadow-md hover:shadow-lg">
            Delete Account
          </button>
        </div>
      </div>
    </div>
  )
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-action-fill mx-auto mb-4"></div>
            <p className="text-muted">Loading profile...</p>
          </div>
        </div>
      }
    >
      <ProfilePageContent />
    </Suspense>
  )
}
