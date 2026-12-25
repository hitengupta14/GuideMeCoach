'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useAPIError } from '@/hooks/useAPIError'
import { apiWrapper } from '@/lib/api-wrapper'

interface RecoveryData {
  /** Null when there is no basis for a number: no data yet, or warning signs logged. */
  recoveryScore: number | null
  status: 'not_enough_data' | 'see_professional' | 'pain' | 'excellent' | 'good' | 'fair' | 'poor'
  headline: string
  careAdvice: string | null
  factors: Array<{ factor: string; impact: number; value: any }>
  recommendations: string[]
  summary?: {
    workoutsThisWeek: number
    workoutsLast14Days: number
    avgSessionDuration: number
    restDaysThisWeek: number
    averageRPE: string | number
  }
}

interface RestDaysData {
  workoutMetrics: {
    totalWorkouts14Days: number
    workoutsPerWeek: number
    avgWorkoutDuration: number
  }
  restDaysRecommendation: {
    daysNeeded: number
    frequency: string
    recommendations: string[]
  }
  restDayActivities: Array<{
    name: string
    description: string
    benefits: string[]
  }>
}

export default function RecoveryHealthComponent() {
  const { handleError, handleSuccess } = useAPIError()
  const [activeTab, setActiveTab] = useState<'recovery' | 'soreness' | 'pain' | 'warmup' | 'rest'>('recovery')
  const [recoveryData, setRecoveryData] = useState<RecoveryData | null>(null)
  const [restDaysData, setRestDaysData] = useState<RestDaysData | null>(null)
  const [sorenessAreas, setSorenessAreas] = useState<Record<string, number>>({
    chest: 3,
    shoulders: 2,
    back: 1,
    quads: 4,
    hamstrings: 2,
  })
  const [painAreas, setPainAreas] = useState<Record<string, number>>({
    shoulder: 0,
    elbow: 0,
    wrist: 0,
    lower_back: 0,
    hip: 0,
    knee: 0,
    ankle: 0,
    neck: 0,
  })
  const [painRedFlags, setPainRedFlags] = useState<Record<string, boolean>>({
    chest_pain: false,
    dizziness: false,
    numbness_tingling: false,
    sharp_radiating_pain: false,
    swelling: false,
    unusual_weakness: false,
  })
  const [painNotes, setPainNotes] = useState('')
  const [painCareAdvice, setPainCareAdvice] = useState<string | null>(null)
  const [painEntries, setPainEntries] = useState<any[]>([])
  const [painLoading, setPainLoading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [workoutFocus, setWorkoutFocus] = useState('upper_body')
  const [warmupType, setWarmupType] = useState<'warmup' | 'cooldown'>('warmup')
  const [warmupData, setWarmupData] = useState<any>(null)

  const fetchPainEntries = useCallback(async () => {
    try {
      setPainLoading(true)
      const { data, error } = await apiWrapper.get<{ entries: any[] }>('/api/recovery/pain')
      if (error) {
        await handleError(error)
        return
      }
      setPainEntries(Array.isArray(data?.entries) ? data?.entries : [])
    } finally {
      setPainLoading(false)
    }
  }, [handleError])

  const fetchRecoveryData = useCallback(async () => {
    try {
      setLoading(true)
      const [recoveryRes, restDaysRes] = await Promise.all([
        apiWrapper.get<RecoveryData>('/api/recovery/score'),
        apiWrapper.get<RestDaysData>('/api/recovery/rest-days'),
      ])

      if (recoveryRes.data) {
        setRecoveryData(recoveryRes.data)
      } else if (recoveryRes.error) {
        await handleError(recoveryRes.error)
      }

      if (restDaysRes.data) {
        setRestDaysData(restDaysRes.data)
      } else if (restDaysRes.error) {
        await handleError(restDaysRes.error)
      }
    } finally {
      setLoading(false)
    }
  }, [handleError])

  useEffect(() => {
    fetchRecoveryData()
  }, [fetchRecoveryData])

  useEffect(() => {
    if (activeTab === 'pain') {
      fetchPainEntries()
    }
  }, [activeTab, fetchPainEntries])

  const handleSorenessSubmit = async () => {
    const { data, error } = await apiWrapper.post<{ success: boolean }>(
      '/api/recovery/soreness',
      { areas: sorenessAreas }
    )

    if (error) {
      await handleError(error)
      return
    }

    handleSuccess('Soreness recorded successfully')
  }

  const handlePainSubmit = async () => {
    const selectedFlags = Object.entries(painRedFlags)
      .filter(([, v]) => v)
      .map(([k]) => k)

    const { data, error } = await apiWrapper.post<{ entry: any; careAdvice?: string | null }>(
      '/api/recovery/pain',
      {
        joints: painAreas,
        redFlags: selectedFlags,
        notes: painNotes || undefined,
      }
    )

    if (error) {
      await handleError(error)
      return
    }

    if (data?.entry) {
      handleSuccess('Pain check-in saved')
      setPainCareAdvice(data.careAdvice ?? null)
      setPainNotes('')
      setPainRedFlags({
        chest_pain: false,
        dizziness: false,
        numbness_tingling: false,
        sharp_radiating_pain: false,
        swelling: false,
        unusual_weakness: false,
      })
      await fetchPainEntries()
      // Pain changes the recovery status, so it is fetched again.
      await fetchRecoveryData()
    }
  }

  const generateWarmup = async () => {
    const { data, error } = await apiWrapper.post<any>(
      '/api/recovery/warmup-cooldown',
      {
        workoutFocus,
        type: warmupType,
        duration: 10,
      }
    )

    if (error) {
      await handleError(error)
      return
    }

    if (data) {
      setWarmupData(data)
      handleSuccess('Routine generated successfully!')
    }
  }

  const getRecoveryColor = (score: number | null) => {
    if (score === null) return 'bg-surface border-line'
    if (score >= 80) return 'bg-success/10 border-success/50'
    if (score >= 60) return 'bg-caution/10 border-caution/50'
    if (score >= 40) return 'bg-caution/10 border-caution/50'
    return 'bg-danger/10 border-danger/50'
  }

  const getRecoveryTextColor = (score: number | null) => {
    if (score === null) return 'text-muted'
    if (score >= 80) return 'text-success'
    if (score >= 60) return 'text-caution'
    if (score >= 40) return 'text-caution'
    return 'text-danger'
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-action-fill mx-auto mb-4" />
          <p className="text-muted">Loading recovery data...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6 py-8">
      {/* Tab Navigation */}
      <div className="bg-surface rounded-lg border border-line overflow-hidden">
        <div className="grid grid-cols-2 md:grid-cols-5 border-b border-line">
          {[
            { id: 'recovery', label: 'Recovery score' },
            { id: 'soreness', label: 'Soreness' },
            { id: 'pain', label: 'Pain' },
            { id: 'warmup', label: 'Warm-up' },
            { id: 'rest', label: 'Rest days' },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              aria-pressed={activeTab === tab.id}
              className={`px-4 py-4 text-center font-medium border-b-2 transition ${
                activeTab === tab.id
                  ? 'border-action-fill text-action'
                  : 'border-transparent text-muted hover:text-fg'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="p-6">
          {/* Recovery Score Tab */}
          {activeTab === 'recovery' && recoveryData && (
            <div className="space-y-6">
              {/* Score Card */}
              {recoveryData.careAdvice && (
                <div role="alert" className="rounded-lg border-2 border-danger/50 bg-danger/10 p-4 text-sm text-fg">
                  <p className="font-bold">{recoveryData.headline}</p>
                  <p className="mt-1">{recoveryData.careAdvice}</p>
                </div>
              )}
              <div className={`rounded-lg p-8 border-2 text-center ${getRecoveryColor(recoveryData.recoveryScore)}`}>
                <h2 className={`text-sm font-medium mb-2 ${getRecoveryTextColor(recoveryData.recoveryScore)}`}>
                  Recovery Status
                </h2>
                {recoveryData.recoveryScore !== null && (
                  <div className="text-5xl font-bold text-fg mb-2">
                    {recoveryData.recoveryScore}
                    <span className="text-2xl">/100</span>
                  </div>
                )}
                <p className={`text-lg font-semibold ${getRecoveryTextColor(recoveryData.recoveryScore)}`}>
                  {recoveryData.headline}
                </p>
              </div>

              {/* Summary Stats */}
              {recoveryData.summary && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="bg-info/10 rounded-lg p-3 text-center border border-info/40">
                    <p className="text-2xl font-bold text-fg">{recoveryData.summary.workoutsThisWeek}</p>
                    <p className="text-xs text-muted mt-1">Workouts This Week</p>
                  </div>
                  <div className="bg-action-fill/10 rounded-lg p-3 text-center border border-action-fill/40">
                    <p className="text-2xl font-bold text-fg">{recoveryData.summary.restDaysThisWeek}</p>
                    <p className="text-xs text-muted mt-1">Rest Days</p>
                  </div>
                  <div className="bg-success/10 rounded-lg p-3 text-center border border-success/50">
                    <p className="text-2xl font-bold text-fg">{recoveryData.summary.avgSessionDuration}</p>
                    <p className="text-xs text-muted mt-1">Avg Duration (min)</p>
                  </div>
                  <div className="bg-caution/10 rounded-lg p-3 text-center border border-caution/50">
                    <p className="text-2xl font-bold text-fg">{recoveryData.summary.averageRPE}</p>
                    <p className="text-xs text-muted mt-1">Avg RPE/10</p>
                  </div>
                </div>
              )}

              {/* Factors */}
              <div>
                <h3 className="font-bold text-fg mb-3">Contributing Factors</h3>
                <div className="space-y-2">
                  {recoveryData.factors.map((factor, idx) => (
                    <div
                      key={idx}
                      className={`p-3 rounded-lg border-l-4 ${
                        factor.impact > 0
                          ? 'border-success/50 bg-success/10'
                          : factor.impact < 0
                            ? 'border-danger/50 bg-danger/10'
                            : 'border-line bg-surface'
                      }`}
                    >
                      <div className="flex justify-between items-center">
                        <p className="font-medium text-fg">{factor.factor}</p>
                        {factor.impact !== 0 && (
                          <span className={`text-sm font-bold ${factor.impact > 0 ? 'text-success' : 'text-danger'}`}>
                            {factor.impact > 0 ? '+' : ''}
                            {factor.impact}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-muted mt-1">{factor.value}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Recommendations */}
              {recoveryData.recommendations.length > 0 && (
                <div className="bg-info/10 border border-info/40 rounded-lg p-4">
                  <h3 className="font-bold text-info mb-2">Recommendations</h3>
                  <ul className="space-y-2 text-sm text-info">
                    {recoveryData.recommendations.map((rec, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-lg">→</span>
                        <span>{rec}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Soreness Tab */}
          {activeTab === 'soreness' && (
            <div className="space-y-4">
              <p className="text-sm text-muted mb-4">
                Rate soreness in each area (0 = no soreness, 10 = extreme pain)
              </p>

              <div className="space-y-4">
                {Object.entries(sorenessAreas).map(([area, level]) => (
                  <div key={area} className="space-y-2">
                    <div className="flex justify-between items-center">
                      <label htmlFor={`soreness-${area}`} className="text-sm font-medium text-fg capitalize">{area} soreness</label>
                      <span className="text-lg font-bold text-action">{level}</span>
                    </div>
                    <input
                      id={`soreness-${area}`}
                      type="range"
                      min="0"
                      max="10"
                      value={level}
                      aria-valuetext={`${level} out of 10`}
                      onChange={e =>
                        setSorenessAreas({
                          ...sorenessAreas,
                          [area]: parseInt(e.target.value),
                        })
                      }
                      className="w-full"
                    />
                  </div>
                ))}
              </div>

              <button
                onClick={handleSorenessSubmit}
                className="w-full px-4 py-3 bg-action-fill text-on-action rounded-lg hover:bg-action-fill/90 transition font-medium mt-4"
              >
                Record Soreness
              </button>
            </div>
          )}

          {/* Pain Tab */}
          {activeTab === 'pain' && (
            <div className="space-y-6">
              <div className="bg-caution/10 border border-caution/50 rounded-lg p-4">
                <p className="text-sm text-caution">
                  This is not medical advice. If you have severe pain or red flags, stop training and seek professional help.
                </p>
              </div>

              <div>
                <p className="text-sm text-muted mb-4">
                  Rate pain in each joint (0 = none, 10 = severe)
                </p>
                <div className="space-y-4">
                  {Object.entries(painAreas).map(([joint, level]) => (
                    <div key={joint} className="space-y-2">
                      <div className="flex justify-between items-center">
                        <label htmlFor={`pain-${joint}`} className="text-sm font-medium text-fg capitalize">
                          {joint.replace(/_/g, ' ')} pain
                        </label>
                        <span className="text-lg font-bold text-action">{level}</span>
                      </div>
                      <input
                        id={`pain-${joint}`}
                        type="range"
                        min="0"
                        max="10"
                        value={level}
                        aria-valuetext={`${level} out of 10`}
                        onChange={(e) =>
                          setPainAreas({
                            ...painAreas,
                            [joint]: parseInt(e.target.value),
                          })
                        }
                        className="w-full"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="font-bold text-fg mb-2">Red flags (check any)</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm text-fg">
                  {[
                    { key: 'chest_pain', label: 'Chest pain or pressure' },
                    { key: 'dizziness', label: 'Dizziness / faintness' },
                    { key: 'numbness_tingling', label: 'Numbness / tingling' },
                    { key: 'sharp_radiating_pain', label: 'Sharp or radiating pain' },
                    { key: 'swelling', label: 'Swelling / sudden inflammation' },
                    { key: 'unusual_weakness', label: 'Unusual weakness or loss of strength' },
                  ].map((f) => (
                    <label key={f.key} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={Boolean(painRedFlags[f.key])}
                        onChange={(e) =>
                          setPainRedFlags({
                            ...painRedFlags,
                            [f.key]: e.target.checked,
                          })
                        }
                      />
                      <span>{f.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-fg mb-2">Notes (optional)</label>
                <textarea
                  value={painNotes}
                  onChange={(e) => setPainNotes(e.target.value)}
                  rows={3}
                  className="w-full px-3 py-2 border border-line rounded-lg"
                  placeholder="e.g., right knee felt sharp on squats"
                  maxLength={2000}
                />
              </div>

              <button
                onClick={handlePainSubmit}
                className="w-full px-4 py-3 bg-action-fill text-on-action rounded-lg hover:bg-action-fill/90 transition font-medium"
              >
                Save Pain Check-in
              </button>

              {painCareAdvice && (
                <p role="alert" className="rounded-lg border-2 border-danger/50 bg-danger/10 p-4 text-sm text-fg">
                  {painCareAdvice}
                </p>
              )}

              <div className="border-t border-line pt-6">
                <h3 className="font-bold text-fg mb-3">Recent Check-ins</h3>
                {painLoading ? (
                  <p className="text-sm text-muted">Loading…</p>
                ) : painEntries.length === 0 ? (
                  <p className="text-sm text-muted">No pain check-ins yet.</p>
                ) : (
                  <div className="space-y-3">
                    {painEntries.slice(0, 5).map((entry) => {
                      const joints = (entry?.joints || {}) as Record<string, number>
                      const maxPain = Object.values(joints).reduce((m, v) => Math.max(m, Number(v) || 0), 0)
                      const flags = Array.isArray(entry?.redFlags) ? entry.redFlags.length : 0
                      return (
                        <div key={entry.id} className="p-4 rounded-lg border border-line bg-raised">
                          <div className="flex items-center justify-between">
                            <div className="text-sm font-semibold text-fg">
                              {entry.recordedAt ? new Date(entry.recordedAt).toLocaleString() : 'Check-in'}
                            </div>
                            <div className="text-xs font-semibold text-action">
                              Max pain {maxPain}/10 • Flags {flags}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Warm-up/Cool-down Tab */}
          {activeTab === 'warmup' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 mb-4">
                <div>
                  <label className="block text-sm font-medium text-fg mb-2">Type</label>
                  <select
                    value={warmupType}
                    onChange={e => setWarmupType(e.target.value as any)}
                    className="w-full px-3 py-2 border border-line rounded-lg"
                  >
                    <option value="warmup">Warm-up</option>
                    <option value="cooldown">Cool-down</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-fg mb-2">Focus Area</label>
                  <select
                    value={workoutFocus}
                    onChange={e => setWorkoutFocus(e.target.value)}
                    className="w-full px-3 py-2 border border-line rounded-lg"
                  >
                    <option value="upper_body">Upper Body</option>
                    <option value="lower_body">Lower Body</option>
                    <option value="full_body">Full Body</option>
                    <option value="push">Push</option>
                    <option value="pull">Pull</option>
                  </select>
                </div>
              </div>

              <button
                onClick={generateWarmup}
                className="w-full px-4 py-3 bg-action-fill text-on-action rounded-lg hover:bg-action-fill/90 transition font-medium"
              >
                Generate Routine
              </button>

              {warmupData && (
                <div className="mt-6 space-y-3">
                  <h3 className="font-bold text-fg">Your {warmupData.type} Routine</h3>
                  {warmupData.routine.map((exercise: any, idx: number) => (
                    <div key={idx} className="p-4 bg-raised rounded-lg border border-line">
                      <div className="flex justify-between items-start mb-2">
                        <h4 className="font-medium text-fg">{exercise.name}</h4>
                        <span className="text-sm text-muted">{exercise.duration} min</span>
                      </div>
                      <p className="text-sm text-muted mb-1">
                        {exercise.sets ? `${exercise.sets} sets` : ''} {exercise.reps}
                      </p>
                      <p className="text-xs text-muted italic">{exercise.instructions}</p>
                    </div>
                  ))}

                  <div className="mt-4 p-4 bg-caution/10 border border-caution/50 rounded-lg">
                    <p className="text-sm font-medium text-caution mb-2">Tips:</p>
                    <ul className="text-xs text-caution space-y-1">
                      {warmupData.tips.map((tip: string, idx: number) => (
                        <li key={idx}>• {tip}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Rest Days Tab */}
          {activeTab === 'rest' && restDaysData && (
            <div className="space-y-6">
              {/* Rest Days Recommendation */}
              <div className="bg-action-fill/10 border border-action-fill/40 rounded-lg p-4">
                <h3 className="font-bold text-action mb-2">Rest Days Recommendation</h3>
                <p className="text-lg font-bold text-action mb-2">
                  {restDaysData.restDaysRecommendation.daysNeeded} day(s) per {restDaysData.restDaysRecommendation.frequency}
                </p>
                <ul className="space-y-1 text-sm text-action">
                  {restDaysData.restDaysRecommendation.recommendations.map((rec, idx) => (
                    <li key={idx}>• {rec}</li>
                  ))}
                </ul>
              </div>

              {/* Workout Metrics */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="bg-raised rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold text-fg">
                    {restDaysData.workoutMetrics.workoutsPerWeek}
                  </p>
                  <p className="text-xs text-muted">workouts/week</p>
                </div>
                <div className="bg-raised rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold text-fg">
                    {restDaysData.workoutMetrics.avgWorkoutDuration}
                  </p>
                  <p className="text-xs text-muted">avg duration</p>
                </div>
                <div className="bg-raised rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold text-fg">
                    {restDaysData.workoutMetrics.totalWorkouts14Days}
                  </p>
                  <p className="text-xs text-muted">workouts (14d)</p>
                </div>
              </div>

              {/* Rest Day Activities */}
              <div>
                <h3 className="font-bold text-fg mb-3">Rest Day Activities</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {restDaysData.restDayActivities.slice(0, 4).map((activity, idx) => (
                    <div key={idx} className="p-4 rounded-lg border border-info/40">
                      <h4 className="font-bold text-fg mb-1">{activity.name}</h4>
                      <p className="text-sm text-muted mb-2">{activity.description}</p>
                      <div className="text-xs">
                        {activity.benefits.map((benefit, bidx) => (
                          <p key={bidx} className="text-action"> {benefit}</p>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
