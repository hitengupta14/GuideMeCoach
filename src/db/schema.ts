import { 
  pgTable, 
  text, 
  integer, 
  doublePrecision,
  timestamp, 
  uuid, 
  boolean,
  jsonb,
  pgEnum,
  uniqueIndex,
  index,
  type PgTableWithColumns
} from 'drizzle-orm/pg-core'

// Enums
export const categoryEnum = pgEnum('category', [
  'strength',
  'mobility',
  'rehab',
  'cardio'
])

export const difficultyEnum = pgEnum('difficulty', [
  'beginner',
  'intermediate',
  'advanced'
])

export const equipmentEnum = pgEnum('equipment', [
  'none',
  'dumbbell',
  'barbell',
  'resistance_band',
  'machine',
  'cable',
  'kettlebell',
  'pull_up_bar',
  'bench'
])

export const locationEnum = pgEnum('location', [
  'home',
  'gym',
  'both'
])

export const movementPatternEnum = pgEnum('movement_pattern', [
  'push',
  'pull',
  'hinge',
  'squat',
  'rotate',
  'carry',
  'isolation'
])

export const adminRoleEnum = pgEnum('admin_role', [
  'super_admin',
  'content_admin',
  'support_admin'
])

export const jointEnum = pgEnum('joint', [
  'knee',
  'lower_back',
  'shoulder',
  'elbow',
  'wrist',
  'hip',
  'ankle',
  'neck'
])

export const jointInvolvementLevelEnum = pgEnum('joint_involvement_level', [
  'low',
  'medium',
  'high'
])

export const pricingTierEnum = pgEnum('pricing_tier', [
  'india',
  'international'
])

export const exerciseSourceEnum = pgEnum('exercise_source', [
  'manual',
  'ai_generated',
  'curated'
])

export const reviewStatusEnum = pgEnum('review_status', [
  'draft',
  'approved'
])

// Main Exercises Table
// @ts-ignore - Self-referencing FK causes circular type inference
export const exercises = pgTable('exercises', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  category: categoryEnum('category').notNull(),
  difficulty: difficultyEnum('difficulty').notNull(),
  equipment: equipmentEnum('equipment').array().notNull(),
  location: locationEnum('location').notNull(),
  movementPattern: movementPatternEnum('movement_pattern').array(),
  
  // Detailed info
  description: text('description').notNull(),
  stepByStep: jsonb('step_by_step').$type<string[]>().notNull(),
  breathingTechnique: text('breathing_technique'),
  tempo: text('tempo'), // e.g., "2-0-2-0"
  commonMistakes: jsonb('common_mistakes').$type<string[]>(),
  injuryRisks: jsonb('injury_risks').$type<string[]>(),
  
  // Benefits structure
  benefits: jsonb('benefits').$type<{
    muscleGrowth?: boolean
    fatLoss?: boolean
    posture?: boolean
    mobility?: boolean
    rehab?: boolean
    sportsPerformance?: boolean
  }>(),
  
  // Medical flags
  medicalFlags: jsonb('medical_flags').$type<{
    notRecommendedFor: string[]
    safeFor: string[]
  }>(),
  
  // Media
  videos: jsonb('videos').$type<{
    demoVideo?: string
    commonMistakesVideo?: string
    beginnerVersionVideo?: string
  }>(),
  
  thumbnailUrl: text('thumbnail_url'),
  
  // Data integrity fields (Phase 1)
  baseExerciseId: uuid('base_exercise_id').references((): any => (exercises as any).id, { onDelete: 'set null' }),
  source: exerciseSourceEnum('source').default('manual').notNull(),
  reviewStatus: reviewStatusEnum('review_status').default('approved').notNull(),
  confidenceScore: integer('confidence_score'), // 0-100, for AI-generated exercises
  
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
})

// Muscle Groups
export const muscleGroups = pgTable('muscle_groups', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  displayName: text('display_name').notNull(),
  bodyPart: text('body_part').notNull(), // chest, back, legs, shoulders, arms, core
  description: text('description'),
  imageUrl: text('image_url'),
})

// Exercise-Muscle Relationship (many-to-many)
export const exerciseMuscles = pgTable('exercise_muscles', {
  id: uuid('id').defaultRandom().primaryKey(),
  exerciseId: uuid('exercise_id').references(() => exercises.id, { onDelete: 'cascade' }).notNull(),
  muscleGroupId: uuid('muscle_group_id').references(() => muscleGroups.id, { onDelete: 'cascade' }).notNull(),
  role: text('role').notNull(), // 'primary', 'secondary', 'stabilizer'
}, (table) => ({
    exerciseMusclesMuscleGroupIdx: index('exercise_muscles_muscle_group_idx').on(table.muscleGroupId),
  oneRolePerMuscle: uniqueIndex('exercise_muscles_exercise_muscle_unique').on(table.exerciseId, table.muscleGroupId),
}))

// Joint Involvement
export const joints = pgTable('joints', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  displayName: text('display_name').notNull(),
  description: text('description'),
})

// Exercise-Joint Relationship
export const exerciseJoints = pgTable('exercise_joints', {
  id: uuid('id').defaultRandom().primaryKey(),
  exerciseId: uuid('exercise_id').references(() => exercises.id, { onDelete: 'cascade' }).notNull(),
  jointId: uuid('joint_id').references(() => joints.id, { onDelete: 'cascade' }).notNull(),
})

// Exercise Alternatives (self-referencing)
export const exerciseAlternatives = pgTable('exercise_alternatives', {
  id: uuid('id').defaultRandom().primaryKey(),
  exerciseId: uuid('exercise_id').references(() => exercises.id, { onDelete: 'cascade' }).notNull(),
  alternativeId: uuid('alternative_id').references(() => exercises.id, { onDelete: 'cascade' }).notNull(),
  type: text('type').notNull(), // 'easier', 'harder', 'equipment_free', 'same_level'
})

// Users
export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name'),
  passwordHash: text('password_hash'), // For local auth
  
  // Profile data
  height: integer('height'), // in cm
  weight: doublePrecision('weight'), // in kg; decimals allowed (72.5)
  age: integer('age'),
  gender: text('gender'), // 'male', 'female', 'other'
  experienceLevel: text('experience_level'), // 'beginner', 'intermediate', 'advanced'
  
  // Goals and preferences
  goals: jsonb('goals').$type<string[]>(), // ['fat_loss', 'muscle_gain', 'posture', 'rehab']
  medicalConditions: jsonb('medical_conditions').$type<string[]>(),
  availableEquipment: jsonb('available_equipment').$type<string[]>(),
  timeAvailability: integer('time_availability'), // minutes per session
  // IANA zone; days, weeks, streaks and reminder hours are the person's own (WRK-05).
  timezone: text('timezone').default('Asia/Kolkata').notNull(),
  preferredLocation: text('preferred_location'), // 'home', 'gym', 'both'
  weakAreas: jsonb('weak_areas').$type<string[]>(),
  painAreas: jsonb('pain_areas').$type<string[]>(),
  
  // Current weight tracking
  currentWeight: doublePrecision('current_weight'), // in kg (for progress)
  targetWeight: doublePrecision('target_weight'), // in kg (goal)
  
  isPremium: boolean('is_premium').default(false),
  subscriptionEndsAt: timestamp('subscription_ends_at', { withTimezone: true }),
  
  // Email verification
  emailVerified: boolean('email_verified').default(false),
  emailVerificationToken: text('email_verification_token'),
  emailVerificationTokenExpiry: timestamp('email_verification_token_expiry', { withTimezone: true }),
  
  // Password reset
  passwordResetToken: text('password_reset_token'),
  passwordResetTokenExpiry: timestamp('password_reset_token_expiry', { withTimezone: true }),
  
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  
  // Admin fields
  isAdmin: boolean('is_admin').default(false),
  adminRole: adminRoleEnum('admin_role'),
  
  // User status management
  status: text('status').default('active').notNull(), // 'active', 'blocked', 'deleted', 'suspended'
  blockedAt: timestamp('blocked_at', { withTimezone: true }),
  blockedReason: text('blocked_reason'),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  deletedReason: text('deleted_reason'),

  // Pending plan changes
  pendingPlanType: text('pending_plan_type'),
  pendingPlanStartsAt: timestamp('pending_plan_starts_at', { withTimezone: true }),

  // Pricing fields
  billingCountry: text('billing_country'),
  pricingTier: pricingTierEnum('pricing_tier'),
  
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
    usersCreatedIdx: index('users_created_idx').on(table.createdAt),
}))

// Feature entitlements (canonical access control flags)
export const entitlements = pgTable(
  'entitlements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    feature: text('feature').notNull(), // e.g., 'premium'
    source: text('source').notNull(), // e.g., 'razorpay_webhook', 'admin', 'promo', 'legacy'
    startsAt: timestamp('starts_at', { withTimezone: true }).defaultNow().notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }), // null = no expiry
    metadata: jsonb('metadata').$type<Record<string, any>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    userFeatureUnique: uniqueIndex('entitlements_user_feature_unique').on(
      t.userId,
      t.feature
    ),
  })
)

// Subscription History (track all subscription changes)
export const subscriptionHistory = pgTable('subscription_history', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  
  action: text('action').notNull(), // 'purchased', 'renewed', 'cancelled', 'upgraded', 'downgraded'
  startDate: timestamp('start_date', { withTimezone: true }).notNull(),
  endDate: timestamp('end_date', { withTimezone: true }),
  planName: text('plan_name'),
  amount: integer('amount'), // in cents
  currency: text('currency').default('INR'),
  
  cancellationReason: text('cancellation_reason'),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  cancelledBy: text('cancelled_by'), // 'user' or admin email
  
  razorpayOrderId: text('razorpay_order_id'),
  razorpaySubscriptionId: text('razorpay_subscription_id'),
  
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
    subscriptionHistoryUserCreatedIdx: index('subscription_history_user_created_idx').on(table.userId, table.createdAt),
}))

// AI Response Cache
export const aiResponseCache = pgTable('ai_response_cache', {
  id: uuid('id').defaultRandom().primaryKey(),
  cacheKey: text('cache_key').notNull().unique(),
  feature: text('feature').notNull(),
  response: jsonb('response').$type<any>().notNull(),
  metadata: jsonb('metadata').$type<Record<string, any>>(),
  hitCount: integer('hit_count').default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  lastAccessedAt: timestamp('last_accessed_at', { withTimezone: true }).defaultNow(),
})

// Refresh Tokens (JWT refresh strategy)
export const refreshTokens = pgTable('refresh_tokens', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  token: text('token').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  replacedBy: uuid('replaced_by').references((): any => (refreshTokens as any).id, { onDelete: 'set null' }),
  deviceInfo: jsonb('device_info').$type<Record<string, any>>(),
  ipAddress: text('ip_address'),
}, (table) => ({
    refreshTokensUserIdx: index('refresh_tokens_user_idx').on(table.userId),
}))

// Favorite Exercises (User's saved exercises)
export const favoriteExercises = pgTable('favorite_exercises', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  exerciseId: uuid('exercise_id').references(() => exercises.id, { onDelete: 'cascade' }).notNull(),
  
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  oneFavoritePerExercise: uniqueIndex('favorite_exercises_user_exercise_unique').on(table.userId, table.exerciseId),
}))

// Achievement Badges
export const achievementBadges = pgTable('achievement_badges', {
  id: uuid('id').defaultRandom().primaryKey(),
  // Stable key of the rule in src/lib/achievements/rules.ts (WRK-04). Null on rows from before it.
  slug: text('slug').unique('achievement_badges_slug_unique'),
  name: text('name').notNull(), // 'Consistency Master', 'First Workout', 'Weight Loss Hero'
  description: text('description').notNull(),
  icon: text('icon').notNull(), // emoji or icon URL
  criteria: jsonb('criteria').$type<{
    type: 'workout_count' | 'days_streak' | 'weight_loss' | 'milestone' // extensible
    value: number
  }>().notNull(),
  
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
})

// User Achievements (Many-to-many: User earned a badge)
export const userAchievements = pgTable('user_achievements', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  badgeId: uuid('badge_id').references(() => achievementBadges.id, { onDelete: 'cascade' }).notNull(),
  
  earnedAt: timestamp('earned_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  oneBadgeOnce: uniqueIndex('user_achievements_user_badge_unique').on(table.userId, table.badgeId),
}))

// Workout Plans
export const workoutPlans = pgTable('workout_plans', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  name: text('name').notNull(),
  description: text('description'),
  durationWeeks: integer('duration_weeks'),
  
  planData: jsonb('plan_data').$type<{
    weeks: Array<{
      weekNumber: number
      days: Array<{
        dayNumber: number
        exercises: Array<{
          exerciseId: string
          sets: number
          reps: string
          restSeconds: number
          notes?: string
        }>
      }>
    }>
  }>(),
  
  isActive: boolean('is_active').default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
    workoutPlansUserIdx: index('workout_plans_user_idx').on(table.userId),
}))

// Workout Sessions (Each workout session)
export const workoutSessions = pgTable('workout_sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  planId: uuid('plan_id').references(() => workoutPlans.id, { onDelete: 'set null' }),
  
  dayName: text('day_name').notNull(), // 'Upper Body A', 'Lower Body B'
  duration: integer('duration').notNull(), // in minutes
  
  notes: text('notes'),
  energyLevel: integer('energy_level'), // 1-10 scale
  difficulty: text('difficulty'), // 'easy', 'moderate', 'hard'
  
  // A session counts (streaks, progress, plan completion) only once it is completed (WRK-02).
  // 'in_progress' while the person trains; 'abandoned' for sessions opened but never finished.
  status: text('status').$type<'in_progress' | 'completed' | 'abandoned'>().notNull().default('completed'),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }), // null until finished
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
    workoutSessionsUserCompletedIdx: index('workout_sessions_user_completed_idx').on(table.userId, table.completedAt),
    workoutSessionsUserCreatedIdx: index('workout_sessions_user_created_idx').on(table.userId, table.createdAt),
    workoutSessionsPlanIdx: index('workout_sessions_plan_idx').on(table.planId),
}))

// Weekly Check-ins (retention + adaptive adjustments history)
export const weeklyCheckins = pgTable(
  'weekly_checkins',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    weekStart: timestamp('week_start', { withTimezone: true }).notNull(), // UTC start-of-week (Mon 00:00)

    feltStrongerOrLighter: boolean('felt_stronger_or_lighter').notNull(),
    planEasyToFollow: integer('plan_easy_to_follow').notNull(), // 1-5
    hadPainOrDiscomfort: boolean('had_pain_or_discomfort').notNull(),

    // A suggestion, not a change: the plan is edited only when the person accepts it (AI-07).
    // Rows written before AI-07 have only the first four fields.
    adjustments: jsonb('adjustments').$type<{
      shouldDeload: boolean
      volumeChange: number
      intensityChange: string
      reason: string
      kind?: string
      careAdvice?: string
      /** 'info' = nothing to change; 'proposed' = waiting for the person; then accepted or dismissed. */
      status?: 'info' | 'proposed' | 'accepted' | 'dismissed'
      planId?: string | null
      decidedAt?: string
      /** What accepting would change, as shown when it was proposed. */
      preview?: { workouts: number; changes: Array<{ dayName: string; exerciseName: string; setsFrom: number; setsTo: number }> }
      appliedChanges?: Array<{ dayName: string; exerciseName: string; setsFrom: number; setsTo: number }>
    }>(),
    // Measured values only: null where there was not enough logged to say (older rows hold numbers).
    performanceData: jsonb('performance_data').$type<{
      averageRPE: number | null
      averageEnergy: number | null
      completionRate: number | null
      missedWorkouts: number | null
      plannedPerWeek?: number | null
      completedSessions?: number
      expectedSessions?: number | null
      windowDays?: number
    }>(),

    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (t) => ({
    uniqueUserWeek: uniqueIndex('weekly_checkins_user_week_unique').on(t.userId, t.weekStart),
  })
)

// Progress Tracking (Individual exercise performance in a session)
export const workoutLogs = pgTable(
  'workout_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    sessionId: uuid('session_id')
      .references(() => workoutSessions.id, { onDelete: 'cascade' })
      .notNull(),
    exerciseId: uuid('exercise_id')
      .references(() => exercises.id, { onDelete: 'cascade' })
      .notNull(),

    plannedSets: integer('planned_sets'),
    completedSets: integer('completed_sets'),
    plannedReps: text('planned_reps'),
    completedReps: text('completed_reps'), // e.g., "10,9,8"
    weight: doublePrecision('weight'), // in kg; decimals allowed (22.5)
    duration: integer('duration'), // in seconds for cardio

    rpe: doublePrecision('rpe'), // Rate of Perceived Exertion (1-10, half points allowed)
    notes: text('notes'),

    performedAt: timestamp('performed_at', { withTimezone: true }).defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (t) => ({
    workoutLogsUserExerciseIdx: index('workout_logs_user_exercise_idx').on(t.userId, t.exerciseId),
    // One log per exercise per session (idempotent writes).
    sessionExerciseUnique: uniqueIndex('workout_logs_session_exercise_unique').on(
      t.sessionId,
      t.exerciseId
    ),
  })
)

// Workout Sets (Set-by-set performance for strength training)
export const workoutSets = pgTable(
  'workout_sets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    sessionId: uuid('session_id')
      .references(() => workoutSessions.id, { onDelete: 'cascade' })
      .notNull(),
    exerciseId: uuid('exercise_id')
      .references(() => exercises.id, { onDelete: 'cascade' })
      .notNull(),
    isWarmup: boolean('is_warmup').default(false).notNull(),
    setNumber: integer('set_number').notNull(),
    completedReps: integer('completed_reps'),
    weight: doublePrecision('weight'), // kg; decimals allowed (22.5)
    rpe: doublePrecision('rpe'), // 1-10, half points allowed
    notes: text('notes'),
    performedAt: timestamp('performed_at', { withTimezone: true }).defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  },
  (t) => ({
    workoutSetsUserExerciseIdx: index('workout_sets_user_exercise_idx').on(t.userId, t.exerciseId),
    workoutSetsUserCreatedIdx: index('workout_sets_user_created_idx').on(t.userId, t.createdAt),
    uniqueSetPerExercise: uniqueIndex('workout_sets_session_exercise_set_unique').on(
      t.sessionId,
      t.exerciseId,
      t.isWarmup,
      t.setNumber
    ),
  })
)

// AI Chatbot Conversations
export const chatConversations = pgTable('chat_conversations', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  
  topic: text('topic').notNull(), // 'exercise_form', 'alternative_exercises', 'safety', 'general'
  title: text('title').notNull(), // User-defined conversation title
  
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
    chatConversationsUserUpdatedIdx: index('chat_conversations_user_updated_idx').on(table.userId, table.updatedAt),
}))

// Chat Messages
export const chatMessages = pgTable('chat_messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  conversationId: uuid('conversation_id').references(() => chatConversations.id, { onDelete: 'cascade' }).notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  
  role: text('role').notNull(), // 'user' | 'assistant'
  content: text('content').notNull(),
  
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
    chatMessagesConversationCreatedIdx: index('chat_messages_conversation_created_idx').on(table.conversationId, table.createdAt),
    chatMessagesUserIdx: index('chat_messages_user_idx').on(table.userId),
}))

// Admin Activity Logs
export const adminActivityLogs = pgTable('admin_activity_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  adminId: uuid('admin_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  
  action: text('action').notNull(), // e.g., 'user_edited', 'exercise_created', 'subscription_modified'
  targetType: text('target_type'), // 'user', 'exercise', 'subscription', etc.
  targetId: text('target_id'),
  metadata: jsonb('metadata').$type<Record<string, any>>(), // Any extra data about the action
  
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
    adminActivityLogsCreatedIdx: index('admin_activity_logs_created_idx').on(table.createdAt),
    adminActivityLogsAdminIdx: index('admin_activity_logs_admin_idx').on(table.adminId),
}))

// Global app settings (single row keyed by "global")
export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(), // e.g., 'global'
  value: jsonb('value').$type<{
    maintenanceMode: boolean
    maxUploadSize: number
    enableRegistration: boolean
    enableSocialAuth: boolean
  }>().notNull(),
  updatedByAdminId: uuid('updated_by_admin_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
})

// Admin email campaigns (broadcast emails)
export const emailCampaigns = pgTable('email_campaigns', {
  id: uuid('id').defaultRandom().primaryKey(),
  createdByAdminId: uuid('created_by_admin_id').references(() => users.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  subject: text('subject').notNull(),
  content: text('content').notNull(), // stored as plain text; rendered to HTML for sending
  audience: jsonb('audience').$type<{
    segment: 'all' | 'premium' | 'inactive' | 'new_users'
    days?: number
  }>().notNull(),
  // draft | sending | paused | sent | partly_sent | failed | cancelled (ADM-01). "sent" means every
  // recipient got it; "partly_sent" means some failed and can be retried.
  status: text('status').default('draft').notNull(),
  recipientCount: integer('recipient_count').default(0).notNull(),
  sentCount: integer('sent_count').default(0).notNull(),
  failedCount: integer('failed_count').default(0).notNull(),
  // Recipients left out because they turned off news emails after the campaign started.
  skippedCount: integer('skipped_count').default(0).notNull(),
  lastError: text('last_error'),
  sentAt: timestamp('sent_at', { withTimezone: true }), // when sending started
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
})

// One row per person a campaign goes to, saved when sending starts, so a campaign can pause,
// resume after an interruption, and never email anyone twice (ADM-01).
export const emailCampaignRecipients = pgTable('email_campaign_recipients', {
  id: uuid('id').defaultRandom().primaryKey(),
  campaignId: uuid('campaign_id').references(() => emailCampaigns.id, { onDelete: 'cascade' }).notNull(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  email: text('email').notNull(),
  status: text('status').default('pending').notNull(), // pending | sending | sent | failed | skipped
  attempts: integer('attempts').default(0).notNull(),
  error: text('error'),
  claimedAt: timestamp('claimed_at', { withTimezone: true }),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
    emailCampaignRecipientsUserIdx: index('email_campaign_recipients_user_idx').on(table.userId),
  oncePerCampaign: uniqueIndex('email_campaign_recipients_once').on(table.campaignId, table.userId),
  byStatus: index('email_campaign_recipients_status_idx').on(table.campaignId, table.status),
}))

// System Metrics (for monitoring)
export const systemMetrics = pgTable('system_metrics', {
  id: uuid('id').defaultRandom().primaryKey(),
  
  metricType: text('metric_type').notNull(), // 'ai_request', 'api_error', 'page_view', 'workout_logged'
  metricName: text('metric_name').notNull(),
  value: integer('value'),
  metadata: jsonb('metadata').$type<Record<string, any>>(),
  
  recordedAt: timestamp('recorded_at', { withTimezone: true }).defaultNow(),
})

// Metrics Counters (DB-backed, aggregated counters)
export const metricsCounters = pgTable('metrics_counters', {
  key: text('key').primaryKey(),
  count: integer('count').default(0).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
})

// Rate Limit Entries (DB-backed fixed-window counters)
export const rateLimitEntries = pgTable('rate_limit_entries', {
  key: text('key').primaryKey(),
  count: integer('count').default(0).notNull(),
  resetAt: timestamp('reset_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
})

// AI Usage Tracking
export const aiUsageLogs = pgTable('ai_usage_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  
  feature: text('feature').notNull(), // 'planner', 'chat', 'recommendations', 'insights'
  model: text('model').notNull(), // 'gpt-4', 'gpt-3.5-turbo'
  tokensUsed: integer('tokens_used'),
  estimatedCost: integer('estimated_cost'), // in cents
  responseTime: integer('response_time'), // milliseconds
  success: boolean('success').default(true),
  errorMessage: text('error_message'),
  
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
    aiUsageLogsUserCreatedIdx: index('ai_usage_logs_user_created_idx').on(table.userId, table.createdAt),
    aiUsageLogsCreatedIdx: index('ai_usage_logs_created_idx').on(table.createdAt),
}))

// AI Usage Quotas (Phase 1 - Critical)
export const aiUsageQuotas = pgTable('ai_usage_quotas', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  
  feature: text('feature').notNull(), // 'planner', 'chat', 'insights', 'edits'
  usedCount: integer('used_count').default(0).notNull(),
  monthlyLimit: integer('monthly_limit').notNull(),
  resetAt: timestamp('reset_at', { withTimezone: true }).notNull(), // Auto-reset monthly
  
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  onePerFeature: uniqueIndex('ai_usage_quotas_user_feature_unique').on(table.userId, table.feature),
}))

// Mobile Push Notification Tokens
export const pushTokens = pgTable('push_tokens', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  platform: text('platform').notNull(), // 'ios' | 'android'
  metadata: jsonb('metadata').$type<{
    deviceUUID?: string
    modelName?: string
    osName?: string
    osVersion?: string
    deviceType?: string
    deviceYearClass?: number
    brand?: string
    appVersion?: string
  }>(),
  disabled: boolean('disabled').default(false),
  lastActiveAt: timestamp('last_active_at', { withTimezone: true }).defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
})

// Notification preferences (user-configurable)
export const notificationPreferences = pgTable('notification_preferences', {
  userId: uuid('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .primaryKey(),
  pushEnabled: boolean('push_enabled').default(true).notNull(),
  dailyWorkoutReminder: boolean('daily_workout_reminder').default(true).notNull(),
  missedWorkoutNudges: boolean('missed_workout_nudges').default(true).notNull(),
  streakReinforcement: boolean('streak_reinforcement').default(true).notNull(),
  renewalReminders: boolean('renewal_reminders').default(true).notNull(),
  // News and offers from admin campaigns. Turned off from a campaign's unsubscribe link too (ADM-01).
  marketingEmails: boolean('marketing_emails').default(true).notNull(),
  // Local hour (0-23) for the daily reminder, and the local day the last one went out, so a
  // reminder is sent once a day whatever the cron schedule (WRK-05).
  reminderHour: integer('reminder_hour').default(18).notNull(),
  lastReminderOn: text('last_reminder_on'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
})

// Joint Involvement (Exercise → Joint mapping with severity level)
export const jointInvolvement = pgTable('joint_involvement', {
  id: uuid('id').defaultRandom().primaryKey(),
  exerciseId: uuid('exercise_id').references(() => exercises.id, { onDelete: 'cascade' }).notNull(),
  joint: jointEnum('joint').notNull(),
  involvementLevel: jointInvolvementLevelEnum('involvement_level').default('medium').notNull(),
  
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  oneEntryPerJoint: uniqueIndex('joint_involvement_exercise_joint_unique').on(table.exerciseId, table.joint),
}))

// User Medical History (User's medical conditions and affected joints)
export const userMedicalHistory = pgTable('user_medical_history', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  
  // Medical conditions
  medicalConditions: jsonb('medical_conditions').$type<string[]>().default([]).notNull(), // ['lower_back_pain', 'knee_pain']
  affectedJoints: jsonb('affected_joints').$type<string[]>().default([]).notNull(), // ['knee', 'lower_back']
  severity: text('severity').default('mild').notNull(), // 'mild', 'moderate', 'severe'
  
  excludeHighImpactActivities: boolean('exclude_high_impact_activities').default(false),
  excludeHeavyLifting: boolean('exclude_heavy_lifting').default(false),
  excludeOverheadMovements: boolean('exclude_overhead_movements').default(false),
  
  notes: text('notes'),
  lastUpdatedAt: timestamp('last_updated_at', { withTimezone: true }).defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  onePerUser: uniqueIndex('user_medical_history_user_unique').on(table.userId),
}))

// Recovery: Pain check-ins (joint pain + red flags)
export const painEntries = pgTable('pain_entries', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  sessionId: uuid('session_id').references(() => workoutSessions.id, { onDelete: 'set null' }),
  recordedAt: timestamp('recorded_at', { withTimezone: true }).defaultNow().notNull(),
  joints: jsonb('joints').$type<Record<string, number>>().default({}).notNull(),
  redFlags: jsonb('red_flags').$type<string[]>().default([]).notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
    painEntriesUserRecordedIdx: index('pain_entries_user_recorded_idx').on(table.userId, table.recordedAt),
    painEntriesSessionIdx: index('pain_entries_session_idx').on(table.sessionId),
}))

// Recovery: Daily Soreness Check-ins
export const sorenessEntries = pgTable('soreness_entries', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  recordedAt: timestamp('recorded_at', { withTimezone: true }).defaultNow().notNull(),
  areas: jsonb('areas').$type<Record<string, number>>().notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
    sorenessEntriesUserRecordedIdx: index('soreness_entries_user_recorded_idx').on(table.userId, table.recordedAt),
}))

// Progress: Measurements history (e.g., weight over time)
export const measurementEntries = pgTable('measurement_entries', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  type: text('type').notNull(), // e.g., 'weight'
  value: doublePrecision('value').notNull(), // e.g., kg; decimals allowed
  recordedAt: timestamp('recorded_at', { withTimezone: true }).defaultNow().notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
    measurementEntriesUserRecordedIdx: index('measurement_entries_user_recorded_idx').on(table.userId, table.recordedAt),
}))

// Export types
export type Exercise = typeof exercises.$inferSelect
export type NewExercise = typeof exercises.$inferInsert
export type MuscleGroup = typeof muscleGroups.$inferSelect
export type User = typeof users.$inferSelect
export type WorkoutPlan = typeof workoutPlans.$inferSelect
export type WorkoutSession = typeof workoutSessions.$inferSelect
export type WorkoutLog = typeof workoutLogs.$inferSelect
export type WorkoutSet = typeof workoutSets.$inferSelect
export type AchievementBadge = typeof achievementBadges.$inferSelect
export type ChatConversation = typeof chatConversations.$inferSelect
export type ChatMessage = typeof chatMessages.$inferSelect
export type AdminActivityLog = typeof adminActivityLogs.$inferSelect
export type SystemMetric = typeof systemMetrics.$inferSelect
export type RateLimitEntry = typeof rateLimitEntries.$inferSelect
export type AIUsageLog = typeof aiUsageLogs.$inferSelect
export type PushToken = typeof pushTokens.$inferSelect
export type NotificationPreferences = typeof notificationPreferences.$inferSelect
export type SubscriptionHistory = typeof subscriptionHistory.$inferSelect
export type Entitlement = typeof entitlements.$inferSelect
export type AIResponseCache = typeof aiResponseCache.$inferSelect
export type RefreshToken = typeof refreshTokens.$inferSelect
export type JointInvolvement = typeof jointInvolvement.$inferSelect
export type UserMedicalHistory = typeof userMedicalHistory.$inferSelect
export type PainEntry = typeof painEntries.$inferSelect
export type SorenessEntry = typeof sorenessEntries.$inferSelect
export type MeasurementEntry = typeof measurementEntries.$inferSelect
export type MetricsCounter = typeof metricsCounters.$inferSelect
export type AppSettings = typeof appSettings.$inferSelect
export type EmailCampaign = typeof emailCampaigns.$inferSelect
