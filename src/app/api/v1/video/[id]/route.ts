import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { videos } from '@/db/schema-mobile'
import { verifySession } from '@/lib/auth-helpers'
import { and, eq } from 'drizzle-orm'

export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const userId = await verifySession(req)
    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const videoId = params.id

    const video = await db
      .select({
        id: videos.id,
        status: videos.status,
        s3Key: videos.s3Key,
        createdAt: videos.createdAt,
        updatedAt: videos.updatedAt,
      })
      .from(videos)
      .where(and(eq(videos.id, videoId), eq(videos.userId, userId)))
      .limit(1)
      .then((rows) => rows[0])

    if (!video) {
      return NextResponse.json(
        { success: false, error: 'Video not found' },
        { status: 404 }
      )
    }

    // Scores saved before analysis was switched off were invented, so they are not returned.
    return NextResponse.json({
      success: true,
      data: {
        status: video.status,
        analysisAvailable: false,
        videoUrl: buildPublicVideoUrl(video.s3Key),
        createdAt: video.createdAt ? new Date(video.createdAt).toISOString() : undefined,
        updatedAt: video.updatedAt ? new Date(video.updatedAt).toISOString() : undefined,
      },
    })
  } catch (error) {
    console.error('Error fetching video analysis:', error)
    return NextResponse.json(
      { success: false, error: 'Failed to fetch analysis' },
      { status: 500 }
    )
  }
}

function buildPublicVideoUrl(key: string): string | null {
  const endpoint = process.env.AWS_S3_ENDPOINT
  if (!endpoint) return null

  try {
    const endpointUrl = new URL(endpoint)
    const bucketName = process.env.AWS_BUCKET_NAME || undefined
    const objectPath = buildObjectPath(endpointUrl, key, bucketName)
    return `${endpointUrl.origin}${objectPath}`
  } catch {
    return null
  }
}

function buildObjectPath(endpointUrl: URL, key: string, bucketName?: string): string {
  const basePath = endpointUrl.pathname === '/' ? '' : endpointUrl.pathname.replace(/\/$/, '')

  let bucketSegment = ''
  if (bucketName) {
    const hostHasBucket = endpointUrl.hostname.startsWith(`${bucketName}.`)
    const pathHasBucket =
      endpointUrl.pathname === `/${bucketName}` ||
      endpointUrl.pathname.startsWith(`/${bucketName}/`)
    if (!hostHasBucket && !pathHasBucket) {
      bucketSegment = `/${bucketName}`
    }
  }

  return `${basePath}${bucketSegment}/${key}`.replace(/\/{2,}/g, '/');
}
