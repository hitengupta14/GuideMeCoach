import {
  pgTable,
  uuid,
  text,
  timestamp,
  jsonb,
  decimal,
  integer,
  varchar,
  index,
  boolean,
  unique,
} from 'drizzle-orm/pg-core';

import { users } from './schema';

// Videos table for form analysis
export const videos = pgTable('videos', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  exerciseId: text('exercise_id'),
  s3Key: text('s3_key').notNull(),
  status: varchar('status', { length: 20 }).default('processing').notNull(), // processing, completed, failed
  aiAnalysis: jsonb('ai_analysis').$type<{
    formScore?: number;
    keyPoints?: Array<{
      timestamp: number;
      feedback: string;
      severity: 'positive' | 'warning' | 'error';
    }>;
    improvements?: string[];
  }>(),
  formScore: decimal('form_score', { precision: 3, scale: 1 }),
  improvements: text('improvements').array(),
  analyzedAt: timestamp('analyzed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// Wearable connections table
export const wearableConnections = pgTable('wearable_connections', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  provider: varchar('provider', { length: 50 }).notNull(), // apple-health, fitbit, google-fit
  accessToken: text('access_token').notNull(),
  refreshToken: text('refresh_token'),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  connectedAt: timestamp('connected_at', { withTimezone: true }).defaultNow().notNull(),
  lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// Wearable data table
export const wearableData = pgTable('wearable_data', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  provider: varchar('provider', { length: 50 }).notNull(),
  metricType: varchar('metric_type', { length: 50 }).notNull(), // heart_rate, steps, calories, sleep, distance, etc
  value: decimal('value', { precision: 10, scale: 2 }),
  unit: varchar('unit', { length: 20 }),
  metadata: jsonb('metadata').$type<Record<string, any>>(),
  recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(),
  syncedAt: timestamp('synced_at', { withTimezone: true }).defaultNow().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// Subscriptions table
export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  stripeSubscriptionId: text('stripe_subscription_id').unique(),
  stripeCustomerId: text('stripe_customer_id'),
  planType: varchar('plan_type', { length: 20 }).notNull(), // basic, pro, elite
  status: varchar('status', { length: 20 }).notNull(), // active, paused, canceled, expired
  price: decimal('price', { precision: 10, scale: 2 }),
  currency: varchar('currency', { length: 3 }).default('USD'),
  interval: varchar('interval', { length: 20 }).default('month'), // month, year
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }),
  currentPeriodStart: timestamp('current_period_start', { withTimezone: true }),
  currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }),
  cancelAt: timestamp('cancel_at', { withTimezone: true }),
  canceledAt: timestamp('canceled_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// Payment transactions table
export const payments = pgTable('payments', {
  id: uuid('id').defaultRandom().primaryKey(),
  // Payments are financial records and outlive a deleted account, without a user.
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  subscriptionId: uuid('subscription_id').references(() => subscriptions.id, { onDelete: 'set null' }),
  provider: varchar('provider', { length: 20 }).default('razorpay').notNull(),
  razorpayPaymentId: text('razorpay_payment_id').unique(),
  razorpayOrderId: text('razorpay_order_id'),
  stripePaymentIntentId: text('stripe_payment_intent_id').unique(),
  // Legacy: paise written as a decimal. Read amountMinor instead (PAY-10).
  amount: decimal('amount', { precision: 10, scale: 2 }).notNull(),
  currency: varchar('currency', { length: 3 }).default('USD'),
  // What was charged, in minor units of `currency` (paise or cents), and how much of it has been
  // refunded (PAY-06, PAY-10).
  amountMinor: integer('amount_minor').notNull(),
  refundedMinor: integer('refunded_minor').default(0).notNull(),
  // succeeded, partially_refunded, refunded, disputed, dispute_lost, failed
  status: varchar('status', { length: 20 }).notNull(),
  description: text('description'),
  metadata: jsonb('metadata').$type<Record<string, any>>(),
  // Pricing audit fields
  detectedCountry: text('detected_country'),
  chargedCurrency: varchar('charged_currency', { length: 3 }),
  // Legacy: major units. Read amountMinor instead.
  chargedAmount: decimal('charged_amount', { precision: 10, scale: 2 }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
    paymentsUserIdx: index('payments_user_idx').on(table.userId),
    paymentsCreatedIdx: index('payments_created_idx').on(table.createdAt),
}));

// What we asked the customer to pay. Written when the order is created, so a later
// payment is checked against our own record instead of data sent with the event.
export const paymentOrders = pgTable(
  'payment_orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    // Kept if the account is deleted: this is a financial record.
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    razorpayOrderId: text('razorpay_order_id').notNull().unique(),
    planType: varchar('plan_type', { length: 20 }).notNull(), // premium, premium-yearly
    // Minor units of `currency` (paise or cents). The column keeps its original name.
    amountMinor: integer('amount_paise').notNull(),
    currency: varchar('currency', { length: 3 }).notNull(),
    status: varchar('status', { length: 20 }).default('created').notNull(), // created, paid
    razorpayPaymentId: text('razorpay_payment_id').unique(),
    metadata: jsonb('metadata').$type<Record<string, any>>().default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    paymentOrdersUserIdx: index('payment_orders_user_idx').on(t.userId),
    statusCreatedIdx: index('payment_orders_status_created_idx').on(t.status, t.createdAt),
  })
);

// Every signed payment webhook, so a failure can be seen and replayed.
export const paymentWebhookEvents = pgTable(
  'payment_webhook_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventId: text('event_id').notNull().unique(),
    eventType: text('event_type').notNull(),
    // received, processed, ignored, rejected (needs a person), failed (will be retried)
    status: varchar('status', { length: 20 }).default('received').notNull(),
    attempts: integer('attempts').default(0).notNull(),
    razorpayOrderId: text('razorpay_order_id'),
    razorpayPaymentId: text('razorpay_payment_id'),
    reason: text('reason'),
    receivedAt: timestamp('received_at', { withTimezone: true }).defaultNow().notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
  },
  (t) => ({
    statusIdx: index('payment_webhook_events_status_idx').on(t.status),
  })
);

// Refunds and disputes on a payment, one row per Razorpay refund or dispute id (PAY-06). Razorpay
// repeats events, so the id makes each one count once.
export const paymentAdjustments = pgTable(
  'payment_adjustments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    paymentId: uuid('payment_id').references(() => payments.id, { onDelete: 'set null' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    kind: varchar('kind', { length: 10 }).notNull(), // refund, dispute
    razorpayId: text('razorpay_id').notNull().unique(),
    amountMinor: integer('amount_minor').notNull(),
    currency: varchar('currency', { length: 3 }).notNull(),
    // refund: pending, processed, failed. dispute: open, won, lost, closed.
    status: varchar('status', { length: 20 }).notNull(),
    reason: text('reason'),
    requestedBy: text('requested_by'), // admin email for refunds started in admin
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    paymentAdjustmentsUserIdx: index('payment_adjustments_user_idx').on(t.userId),
    paymentAdjustmentsUpdatedIdx: index('payment_adjustments_updated_idx').on(t.updatedAt),
    paymentIdx: index('payment_adjustments_payment_idx').on(t.paymentId),
  })
);

// Reminders before a prepaid pass ends (PAY-07). Saved before sending, one per pass end date and
// kind, so a rerun of the job cannot email anyone twice.
export const billingReminders = pgTable(
  'billing_reminders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    passEndsAt: timestamp('pass_ends_at', { withTimezone: true }).notNull(),
    kind: varchar('kind', { length: 10 }).notNull(), // 7d, 1d
    sentAt: timestamp('sent_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    oncePerPass: unique('billing_reminders_once').on(t.userId, t.passEndsAt, t.kind),
  })
);

// Mobile app sessions (for tracking mobile usage)
export const mobileSessions = pgTable('mobile_sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  deviceId: text('device_id').notNull(),
  deviceType: varchar('device_type', { length: 50 }), // ios, android
  appVersion: text('app_version'),
  osVersion: text('os_version'),
  lastActiveAt: timestamp('last_active_at', { withTimezone: true }).defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
