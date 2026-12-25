/**
 * Email utility for sending emails via Resend
 */

import { Resend } from 'resend'
import { logger } from './logger'
import { AI_FEATURE_LIMITS } from './ai-quota-limits'
import { PLAN_DETAILS, REFUND_POLICY, formatMoney } from './plans'

let resendInstance: Resend | null = null

function getResendInstance(): Resend {
  if (!resendInstance) {
    resendInstance = new Resend(process.env.RESEND_API_KEY)
  }
  return resendInstance
}

interface EmailOptions {
  to: string
  subject: string
  html: string
  text?: string
  /** Extra headers, such as List-Unsubscribe on campaign emails. */
  headers?: Record<string, string>
  /** The provider sends at most one email per key (for 24 hours), so a retry cannot repeat it. */
  idempotencyKey?: string
}

/**
 * Send email via Resend
 */
export async function sendEmail(options: EmailOptions): Promise<boolean> {
  try {
    // If no API key, fall back to console logging for development
    if (!process.env.RESEND_API_KEY) {
      logger.warn('RESEND_API_KEY not set, logging email to console')
      console.log('='.repeat(60))
      console.log(' EMAIL (Development Mode - No API Key)')
      console.log('='.repeat(60))
      console.log(`To: ${options.to}`)
      console.log(`Subject: ${options.subject}`)
      console.log('---')
      console.log(options.text || options.html)
      console.log('='.repeat(60))
      return true
    }

    const resend = getResendInstance()
    // Send via Resend
    const { data, error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || 'GuideMeCoach <onboarding@resend.dev>',
      to: [options.to],
      subject: options.subject,
      html: options.html,
      text: options.text,
      ...(options.headers ? { headers: options.headers } : {}),
    }, options.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : undefined)

    if (error) {
      logger.error('Resend email error', error as Error, {
        to: options.to.substring(0, 5) + '***',
        subject: options.subject,
      })
      return false
    }

    logger.info('Email sent successfully', {
      to: options.to.substring(0, 5) + '***',
      subject: options.subject,
      messageId: data?.id,
    })

    return true
  } catch (error) {
    logger.error('Failed to send email', error as Error, {
      to: options.to.substring(0, 5) + '***',
      subject: options.subject,
    })
    return false
  }
}

/**
 * Email verification template
 */
export function getVerificationEmailHtml(token: string, appUrl: string): { html: string; text: string } {
  // Use API route to perform verification (then redirects to a friendly UI page).
  const verifyUrl = `${appUrl}/api/auth/verify?token=${token}`

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 30px; text-align: center; }
        .content { background: #f9f9f9; padding: 30px; }
        .button { display: inline-block; background: #667eea; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; margin: 20px 0; }
        .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1> Welcome to GuideMeCoach!</h1>
        </div>
        <div class="content">
          <h2>Verify Your Email</h2>
          <p>Thanks for signing up! Please verify your email address to get started.</p>
          <p>
            <a href="${verifyUrl}" class="button">Verify Email Address</a>
          </p>
          <p>Or copy and paste this link into your browser:</p>
          <p style="word-break: break-all; color: #667eea;">${verifyUrl}</p>
          <p><small>This link will expire in 24 hours.</small></p>
        </div>
        <div class="footer">
          <p>If you didn't create an account, you can safely ignore this email.</p>
          <p>&copy; 2026 GuideMeCoach. All rights reserved.</p>
        </div>
      </div>
    </body>
    </html>
  `

  const text = `
Welcome to GuideMeCoach!

Please verify your email address by clicking the link below:

${verifyUrl}

This link will expire in 24 hours.

If you didn't create an account, you can safely ignore this email.

© 2026 GuideMeCoach. All rights reserved.
  `

  return { html, text }
}

/**
 * Password reset email template
 */
export function getPasswordResetEmailHtml(token: string, appUrl: string): { html: string; text: string } {
  const resetUrl = `${appUrl}/auth/reset-password?token=${token}`

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: #667eea; color: white; padding: 30px; text-align: center; }
        .content { background: #f9f9f9; padding: 30px; }
        .button { display: inline-block; background: #667eea; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; margin: 20px 0; }
        .warning { background: #fff3cd; border-left: 4px solid #ffc107; padding: 12px; margin: 20px 0; }
        .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1> Reset Your Password</h1>
        </div>
        <div class="content">
          <h2>Password Reset Request</h2>
          <p>We received a request to reset your password. Click the button below to create a new password:</p>
          <p>
            <a href="${resetUrl}" class="button">Reset Password</a>
          </p>
          <p>Or copy and paste this link into your browser:</p>
          <p style="word-break: break-all; color: #667eea;">${resetUrl}</p>
          <div class="warning">
            <strong> Security Notice:</strong>
            <p>This link will expire in 1 hour. If you didn't request a password reset, please ignore this email or contact support if you're concerned.</p>
          </div>
        </div>
        <div class="footer">
          <p>&copy; 2026 GuideMeCoach. All rights reserved.</p>
        </div>
      </div>
    </body>
    </html>
  `

  const text = `
Password Reset Request

We received a request to reset your password. Click the link below to create a new password:

${resetUrl}

This link will expire in 1 hour.

If you didn't request a password reset, please ignore this email or contact support if you're concerned.

© 2026 GuideMeCoach. All rights reserved.
  `

  return { html, text }
}

/**
 * Sent when someone tries to sign up with an email that already has an account. Signup shows
 * the same result either way, so this email is how the real owner finds out.
 */
export function getAccountExistsEmailHtml(appUrl: string): { html: string; text: string } {
  const loginUrl = `${appUrl}/auth/login`
  const resetUrl = `${appUrl}/auth/reset-password`
  const html = `
    <!DOCTYPE html>
    <html>
    <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
      <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
        <h2>You already have a GuideMeCoach account</h2>
        <p>Someone, probably you, tried to create a new account with this email address. You already have one.</p>
        <p><a href="${loginUrl}">Log in</a>, or <a href="${resetUrl}">reset your password</a> if you have forgotten it.</p>
        <p>If this wasn't you, you can ignore this email. Your account has not changed.</p>
      </div>
    </body>
    </html>
  `
  const text = `You already have a GuideMeCoach account

Someone, probably you, tried to create a new account with this email address. You already have one.

Log in: ${loginUrl}
Reset your password: ${resetUrl}

If this wasn't you, you can ignore this email. Your account has not changed.`
  return { html, text }
}

/** Escapes text placed inside an HTML email. */
function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

const paidLimits = AI_FEATURE_LIMITS.paid
const PREMIUM_INCLUDES = [
  `${paidLimits.planner} AI workout plans a month`,
  `${paidLimits.chat} messages a month with the AI coach`,
  `${paidLimits.insights} AI progress reviews a month`,
  `${paidLimits.edits} AI plan changes a month`,
]

function emailDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })
}

function simpleEmail(title: string, bodyHtml: string, footerHtml = '') {
  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      body { font-family: Arial, sans-serif; line-height: 1.6; color: #1b1d1f; margin: 0; padding: 24px; background: #f4f5f2; }
      .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 8px; padding: 28px; }
      .button { display: inline-block; background: #ffb224; color: #1b1d1f; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; }
      td { padding: 6px 0; vertical-align: top; }
      .footer { color: #5c6166; font-size: 12px; margin-top: 24px; }
    </style>
  </head>
  <body>
    <div class="container">
      <h1 style="font-size: 22px; margin-top: 0;">${escapeHtml(title)}</h1>
      ${bodyHtml}
      <p class="footer">Questions? Reply to this email or write to support@guidemecoach.com.<br />&copy; ${new Date().getFullYear()} GuideMeCoach</p>${footerHtml}
    </div>
  </body>
</html>`
}

/**
 * An admin campaign email (ADM-01). The content is plain text written by an admin, so it is
 * escaped. Every one carries a link that turns off news emails without signing in.
 */
export function getCampaignEmail(options: { subject: string; content: string; unsubscribeUrl: string; settingsUrl: string }) {
  const body = options.content
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br />')}</p>`)
    .join('\n')
  const footer = `<p class="footer">You get this because you have a GuideMeCoach account. <a href="${escapeHtml(options.unsubscribeUrl)}">Stop news emails</a> or choose which emails you get in <a href="${escapeHtml(options.settingsUrl)}">settings</a>.</p>`
  const html = simpleEmail(options.subject, body, footer)
  const text = `${options.content}\n\n---\nStop news emails: ${options.unsubscribeUrl}\nChoose which emails you get: ${options.settingsUrl}`
  return { html, text }
}

/**
 * Sent after a payment is captured. Premium is a prepaid pass: it does not renew.
 */
export function getPaymentSuccessEmailHtml(options: {
  name: string
  planType: 'premium' | 'premium-yearly'
  amount: number
  currency: string
  subscriptionEndsAt: string
  appUrl: string
}): { html: string; text: string } {
  const planName = PLAN_DETAILS[options.planType].name
  const paid = formatMoney(options.amount, options.currency)
  const until = emailDate(options.subscriptionEndsAt)

  const html = simpleEmail(
    'Payment received',
    `<p>Hi ${escapeHtml(options.name)}, thank you. Premium is on.</p>
      <table>
        <tr><td style="padding-right: 16px;"><strong>Pass</strong></td><td>${escapeHtml(planName)}</td></tr>
        <tr><td style="padding-right: 16px;"><strong>Paid</strong></td><td>${escapeHtml(paid)}</td></tr>
        <tr><td style="padding-right: 16px;"><strong>Premium until</strong></td><td>${escapeHtml(until)}</td></tr>
      </table>
      <p>This was a one-time payment. It does not renew, and we will never charge you again automatically. We will email you before it ends.</p>
      <p><strong>Included:</strong></p>
      <ul>${PREMIUM_INCLUDES.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>
      <p>${escapeHtml(REFUND_POLICY)}</p>
      <p><a class="button" href="${options.appUrl}/today">Open GuideMeCoach</a></p>`
  )

  const text = `Payment received

Hi ${options.name}, thank you. Premium is on.

Pass: ${planName}
Paid: ${paid}
Premium until: ${until}

This was a one-time payment. It does not renew, and we will never charge you again automatically. We will email you before it ends.

Included:
${PREMIUM_INCLUDES.map((i) => `- ${i}`).join('\n')}

${REFUND_POLICY}

Open GuideMeCoach: ${options.appUrl}/today

Questions? Reply to this email or write to support@guidemecoach.com.`

  return { html, text }
}

/**
 * Sent before a pass ends. Nothing renews, so this is the person's only reminder to extend.
 */
export function getSubscriptionExpiryEmailHtml(options: {
  name: string
  daysRemaining: number
  subscriptionEndsAt: string
  appUrl: string
}): { html: string; text: string } {
  const until = emailDate(options.subscriptionEndsAt)
  const days = `${options.daysRemaining} day${options.daysRemaining !== 1 ? 's' : ''}`

  const html = simpleEmail(
    `Premium ends in ${days}`,
    `<p>Hi ${escapeHtml(options.name)}, your Premium pass ends on <strong>${escapeHtml(until)}</strong>.</p>
      <p>Passes do not renew, so nothing will be charged. After that date your plans, workout log and progress stay, and the AI features stop until you buy another pass. A pass bought now starts when this one ends, so you lose no days.</p>
      <p><a class="button" href="${options.appUrl}/pricing">Extend Premium</a></p>`
  )

  const text = `Premium ends in ${days}

Hi ${options.name}, your Premium pass ends on ${until}.

Passes do not renew, so nothing will be charged. After that date your plans, workout log and progress stay, and the AI features stop until you buy another pass. A pass bought now starts when this one ends, so you lose no days.

Extend Premium: ${options.appUrl}/pricing

Questions? Reply to this email or write to support@guidemecoach.com.`

  return { html, text }
}

/**
 * Send payment success email
 */
export async function sendPaymentSuccessEmail(options: {
  email: string
  name: string
  planType: 'premium' | 'premium-yearly'
  amount: number
  currency: string
  subscriptionEndsAt: string
}): Promise<boolean> {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  const { html, text } = getPaymentSuccessEmailHtml({ ...options, appUrl })

  return sendEmail({
    to: options.email,
    subject: 'Payment received: GuideMeCoach Premium',
    html,
    text,
  })
}

/**
 * Send subscription expiry warning email
 */
export async function sendSubscriptionExpiryEmail(options: {
  email: string
  name: string
  daysRemaining: number
  subscriptionEndsAt: string
}): Promise<boolean> {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  const { html, text } = getSubscriptionExpiryEmailHtml({ ...options, appUrl })

  const subject = `Your Premium pass ends in ${options.daysRemaining} day${options.daysRemaining !== 1 ? 's' : ''}`

  return sendEmail({
    to: options.email,
    subject,
    html,
    text,
  })
}

/**
 * Send progress summary email
 */
export async function sendProgressEmail(options: {
  email: string
  name: string
  insights: string
  stats: {
    totalWorkouts: number
    avgDuration: number
    avgEnergyLevel: number
    exercisesTracked: number
    topExercises: string[]
  }
  period: {
    weeks: number
    from: string
    to: string
  }
}): Promise<boolean> {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 30px; text-align: center; }
        .content { background: #f9f9f9; padding: 30px; }
        .stats-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 15px; margin: 20px 0; }
        .stat-card { background: white; border: 1px solid #ddd; padding: 15px; border-radius: 8px; }
        .stat-value { font-size: 24px; font-weight: bold; color: #667eea; }
        .stat-label { color: #666; font-size: 12px; text-transform: uppercase; }
        .insights { background: white; border-left: 4px solid #667eea; padding: 20px; margin: 20px 0; }
        .insight-text { white-space: pre-wrap; font-size: 14px; line-height: 1.8; }
        .button { display: inline-block; background: #667eea; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; margin: 20px 0; }
        .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1> Your Weekly Progress Summary</h1>
          <p style="margin: 10px 0 0 0; opacity: 0.9;">Last ${options.period.weeks} weeks</p>
        </div>
        <div class="content">
          <h2>Hey ${options.name}! </h2>
          <p>Here's your personalized progress analysis for the period ${options.period.from} to ${options.period.to}:</p>
          
          <div class="stats-grid">
            <div class="stat-card">
              <div class="stat-label">Total Workouts</div>
              <div class="stat-value">${options.stats.totalWorkouts}</div>
            </div>
            <div class="stat-card">
              <div class="stat-label">Avg Duration</div>
              <div class="stat-value">${Math.round(options.stats.avgDuration)}m</div>
            </div>
            <div class="stat-card">
              <div class="stat-label">Energy Level</div>
              <div class="stat-value">${Math.round(options.stats.avgEnergyLevel)}/10</div>
            </div>
            <div class="stat-card">
              <div class="stat-label">Exercises</div>
              <div class="stat-value">${options.stats.exercisesTracked}</div>
            </div>
          </div>

          <div class="insights">
            <h3 style="margin-top: 0; color: #333;"> AI Analysis</h3>
            <div class="insight-text">${options.insights}</div>
          </div>

          <p style="text-align: center;">
            <a href="${process.env.APP_URL || 'https://guidemecoach.com'}/progress" class="button">View Full Dashboard</a>
          </p>
        </div>
        <div class="footer">
          <p>This is an automated progress summary from GuideMeCoach.</p>
          <p>&copy; 2026 GuideMeCoach. All rights reserved.</p>
        </div>
      </div>
    </body>
    </html>
  `

  const text = `
Your Weekly Progress Summary
Last ${options.period.weeks} weeks

Hi ${options.name},

Here's your personalized progress analysis for ${options.period.from} to ${options.period.to}:

Total Workouts: ${options.stats.totalWorkouts}
Avg Duration: ${Math.round(options.stats.avgDuration)} minutes
Energy Level: ${Math.round(options.stats.avgEnergyLevel)}/10
Exercises Tracked: ${options.stats.exercisesTracked}

AI Analysis:
${options.insights}

View your full dashboard: ${process.env.APP_URL || 'https://guidemecoach.com'}/progress

This is an automated progress summary from GuideMeCoach.
© 2026 GuideMeCoach. All rights reserved.
  `

  return sendEmail({
    to: options.email,
    subject: `Your ${options.period.weeks}-Week Progress Summary - GuideMeCoach `,
    html,
    text,
  })
}
