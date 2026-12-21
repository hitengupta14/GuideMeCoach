import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/db'
import { favoriteExercises, exercises } from '@/db/schema'
import { eq, and } from 'drizzle-orm'
import { verifySession } from '@/lib/auth-helpers'

// Get user's favorite exercises
export async function GET(request: NextRequest, props: { params: Promise<{ userId: string }> }) {
  const params = await props.params;
  try {
    const { userId } = params
    const authUserId = await verifySession(request)
    if (!authUserId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (authUserId !== userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const favorites = await db
      .select({
        id: favoriteExercises.id,
        exerciseId: exercises.id,
        name: exercises.name,
        category: exercises.category,
        difficulty: exercises.difficulty,
        createdAt: favoriteExercises.createdAt,
      })
      .from(favoriteExercises)
      .innerJoin(exercises, eq(favoriteExercises.exerciseId, exercises.id))
      .where(eq(favoriteExercises.userId, userId))

    return NextResponse.json(favorites)
  } catch (error) {
    console.error('Error fetching favorites:', error)
    return NextResponse.json({ error: 'Failed to fetch favorites' }, { status: 500 })
  }
}

// Add to favorites
export async function POST(request: NextRequest, props: { params: Promise<{ userId: string }> }) {
  const params = await props.params;
  try {
    const { userId } = params
    const authUserId = await verifySession(request)
    if (!authUserId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (authUserId !== userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const body = await request.json()
    const { exerciseId } = body

    if (!exerciseId) {
      return NextResponse.json({ error: 'exerciseId is required' }, { status: 400 })
    }

    // Check if already favorited
    const existing = await db
      .select()
      .from(favoriteExercises)
      .where(
        and(
          eq(favoriteExercises.userId, userId),
          eq(favoriteExercises.exerciseId, exerciseId)
        )
      )
      .limit(1)

    if (existing.length > 0) {
      return NextResponse.json({ error: 'Already favorited' }, { status: 409 })
    }

    // Two quick taps can both pass the check above; the unique rule keeps one.
    const newFavorite = await db
      .insert(favoriteExercises)
      .values({
        userId,
        exerciseId,
      })
      .onConflictDoNothing()
      .returning()

    if (newFavorite.length === 0) {
      return NextResponse.json({ error: 'Already favorited' }, { status: 409 })
    }
    return NextResponse.json(newFavorite[0], { status: 201 })
  } catch (error) {
    console.error('Error adding favorite:', error)
    return NextResponse.json({ error: 'Failed to add favorite' }, { status: 500 })
  }
}

// Remove from favorites
export async function DELETE(request: NextRequest, props: { params: Promise<{ userId: string }> }) {
  const params = await props.params;
  try {
    const { userId } = params
    const authUserId = await verifySession(request)
    if (!authUserId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (authUserId !== userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const body = await request.json()
    const { exerciseId } = body

    if (!exerciseId) {
      return NextResponse.json({ error: 'exerciseId is required' }, { status: 400 })
    }

    await db
      .delete(favoriteExercises)
      .where(
        and(
          eq(favoriteExercises.userId, userId),
          eq(favoriteExercises.exerciseId, exerciseId)
        )
      )

    return NextResponse.json({ message: 'Removed from favorites' })
  } catch (error) {
    console.error('Error removing favorite:', error)
    return NextResponse.json({ error: 'Failed to remove favorite' }, { status: 500 })
  }
}
