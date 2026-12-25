/**
 * Razorpay: orders for prepaid passes, and signature checks. Premium is sold as one-time
 * passes (no Razorpay Subscriptions); prices live in `src/lib/plans.ts`.
 */

import crypto from 'crypto'
import Razorpay from 'razorpay'
import type { PlanType } from '@/lib/plans'

// Razorpay instance (server-side only)
let razorpayInstance: Razorpay | null = null

export function getRazorpayInstance(): Razorpay {
  if (!razorpayInstance) {
    const keyId = process.env.RAZORPAY_KEY_ID
    const keySecret = process.env.RAZORPAY_KEY_SECRET

    if (!keyId || !keySecret) {
      throw new Error('Razorpay credentials not configured. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to .env')
    }

    razorpayInstance = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    })
  }

  return razorpayInstance
}

/** Constant-time comparison, so response timing does not reveal a signature. */
function safeEqual(expected: string, received: string): boolean {
  const a = Buffer.from(expected)
  const b = Buffer.from(String(received))
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

/**
 * Create an order for a prepaid pass. Amount and currency are decided on the server
 * (`decidePricing`); the amount is in minor units (paise or cents).
 */
export async function createRazorpayOrderWithPricing(
  amountMinor: number,
  currency: string,
  planType: PlanType,
  userId: string,
  notes?: Record<string, string>
) {
  const razorpay = getRazorpayInstance()

  const shortUserId = userId.substring(0, 8)
  const timestamp = Date.now().toString().slice(-5)
  const receipt = `ord_${shortUserId}_${timestamp}`.substring(0, 40)

  const order = await razorpay.orders.create({
    amount: amountMinor,
    currency,
    receipt,
    payment_capture: true, // access is granted only after capture
    notes: {
      userId,
      planType,
      ...(notes || {}),
    },
  })

  return {
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    keyId: process.env.RAZORPAY_KEY_ID,
  }
}

/**
 * Verify Razorpay payment signature
 */
export function verifyRazorpaySignature(
  orderId: string,
  paymentId: string,
  signature: string
): boolean {
  const keySecret = process.env.RAZORPAY_KEY_SECRET

  if (!keySecret) {
    throw new Error('RAZORPAY_KEY_SECRET not configured')
  }

  const generatedSignature = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex')

  return safeEqual(generatedSignature, signature)
}

/**
 * Verify webhook signature
 */
export function verifyWebhookSignature(
  webhookBody: string,
  webhookSignature: string
): boolean {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET

  if (!webhookSecret) {
    throw new Error('RAZORPAY_WEBHOOK_SECRET not configured')
  }

  const expectedSignature = crypto
    .createHmac('sha256', webhookSecret)
    .update(webhookBody)
    .digest('hex')

  return safeEqual(expectedSignature, webhookSignature)
}
