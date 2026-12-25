import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { users } from '@/db/schema'
import { payments } from '@/db/schema-mobile'
import { and, eq } from 'drizzle-orm'
import { verifySession } from '@/lib/auth-helpers'
import { withApiTelemetry } from '@/lib/api-telemetry'
import { PLAN_DETAILS } from '@/lib/plans'

function asciiSafe(value: string) {
  return value.replace(/[^\x20-\x7E]/g, '?')
}

function pdfEscape(value: string) {
  return asciiSafe(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
}

function buildSimplePdf(lines: string[]): Buffer {
  const fontSizeTitle = 16
  const fontSizeBody = 10
  const left = 72
  let y = 740
  const leading = 14

  const content: string[] = []
  content.push('BT')
  content.push(`/F1 ${fontSizeTitle} Tf`)
  content.push(`${left} ${y} Td`)
  content.push(`(${pdfEscape(lines[0] || 'Invoice')}) Tj`)

  content.push(`/F1 ${fontSizeBody} Tf`)
  for (let i = 1; i < lines.length; i += 1) {
    y -= leading
    content.push(`0 -${leading} Td`)
    content.push(`(${pdfEscape(lines[i] || '')}) Tj`)
  }
  content.push('ET')

  const stream = content.join('\n') + '\n'

  const objects: string[] = []
  objects.push('%PDF-1.4')
  objects.push('%\u00e2\u00e3\u00cf\u00d3')

  const xref: number[] = []
  const chunks: Buffer[] = []
  const pushObj = (objNum: number, body: string) => {
    xref[objNum] = Buffer.concat(chunks).length
    chunks.push(Buffer.from(`${objNum} 0 obj\n${body}\nendobj\n`, 'utf8'))
  }

  chunks.push(Buffer.from(objects.join('\n') + '\n', 'utf8'))

  pushObj(1, '<< /Type /Catalog /Pages 2 0 R >>')
  pushObj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>')
  pushObj(
    3,
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>'
  )
  pushObj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  pushObj(5, `<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}endstream`)

  const xrefStart = Buffer.concat(chunks).length
  const maxObj = 5
  const xrefLines: string[] = []
  xrefLines.push('xref')
  xrefLines.push(`0 ${maxObj + 1}`)
  xrefLines.push('0000000000 65535 f ')
  for (let i = 1; i <= maxObj; i += 1) {
    const offset = xref[i] || 0
    xrefLines.push(`${String(offset).padStart(10, '0')} 00000 n `)
  }
  const trailer = [
    'trailer',
    `<< /Size ${maxObj + 1} /Root 1 0 R >>`,
    'startxref',
    String(xrefStart),
    '%%EOF',
    '',
  ].join('\n')

  chunks.push(Buffer.from(xrefLines.join('\n') + '\n' + trailer, 'utf8'))

  return Buffer.concat(chunks)
}

/**
 * "INR 2,499.00" or "USD 49.00". The PDF uses the built-in Helvetica font, which has no rupee
 * sign (it used to print "?"), so receipts use the ISO currency code, which is unambiguous.
 */
function formatAmount(amountMinor: number, currency: string) {
  const major = (amountMinor / 100).toLocaleString(currency === 'INR' ? 'en-IN' : 'en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return `${currency} ${major}`
}

const STATUS_WORDS: Record<string, string> = {
  succeeded: 'Paid',
  partially_refunded: 'Paid, partly refunded',
  refunded: 'Refunded',
  disputed: 'Paid, under dispute',
  dispute_lost: 'Reversed after a dispute',
  failed: 'Failed (not charged)',
}

export const GET = withApiTelemetry(
  async (req: NextRequest, props: { params: Promise<{ paymentId: string }> }) => {
    const params = await props.params
    const userId = await verifySession(req)
    if (!userId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const [payment] = await db
      .select()
      .from(payments)
      .where(and(eq(payments.id, params.paymentId), eq(payments.userId, userId)))
      .limit(1)

    if (!payment) {
      return NextResponse.json({ success: false, error: 'Payment not found' }, { status: 404 })
    }

    const [user] = await db
      .select({ name: users.name, email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)

    const created = payment.createdAt ? new Date(payment.createdAt as any) : new Date()
    const currency = payment.currency || 'INR'
    const meta: any = payment.metadata || {}
    const planType = meta?.planType === 'premium-yearly' ? 'premium-yearly' : meta?.planType === 'premium' ? 'premium' : null
    // Names in scripts the PDF font cannot draw are left out rather than printed as "?".
    const name = user?.name && /^[\x20-\x7E]+$/.test(user.name) ? user.name : null

    // Not a tax invoice: the business is not registered for GST, so no tax is charged or shown (PAY-10).
    const lines: string[] = []
    lines.push('GuideMeCoach - Payment receipt')
    lines.push(`Receipt: ${payment.razorpayPaymentId ?? payment.id}`)
    lines.push(`Date: ${created.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })}`)
    lines.push(`Paid by: ${name ? `${name} <${user?.email ?? ''}>` : user?.email ?? ''}`)
    lines.push('')
    lines.push(`Item: ${planType ? PLAN_DETAILS[planType].name : 'GuideMeCoach Premium'} (prepaid pass; does not renew)`)
    if (meta?.grantedFrom && meta?.grantedTo) {
      const d = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })
      lines.push(`Premium from ${d(meta.grantedFrom)} to ${d(meta.grantedTo)}`)
    }
    lines.push(`Amount: ${formatAmount(payment.amountMinor, currency)}`)
    if (payment.refundedMinor > 0) lines.push(`Refunded: ${formatAmount(payment.refundedMinor, currency)}`)
    lines.push(`Status: ${STATUS_WORDS[payment.status] ?? payment.status}`)
    lines.push('')
    lines.push('Paid through Razorpay.')
    if (payment.razorpayOrderId) lines.push(`Razorpay order: ${payment.razorpayOrderId}`)
    lines.push('Questions: support@guidemecoach.com')

    const pdf = buildSimplePdf(lines)
    const pdfBody = new Uint8Array(pdf).buffer
    const filename = `guidemecoach-receipt-${payment.id}.pdf`

    return new NextResponse(pdfBody, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${filename}"`,
        'Cache-Control': 'private, max-age=0, no-cache',
      },
    })
  },
  { name: 'v1.subscription.receipt.pdf' }
)
