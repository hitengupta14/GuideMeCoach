// Medical condition database with exercise recommendations
export const MEDICAL_CONDITIONS = {
  knee_pain: {
    name: 'Knee Pain',
    avoidPatterns: ['deep_squat', 'high_impact'],
    avoidMovements: ['squat', 'jump'],
    preferredDifficulty: 'beginner',
    preferredLocations: ['home', 'gym'],
    safeExercises: ['leg_press', 'leg_extension', 'leg_curl', 'step_ups_light'],
    recommendations: 'Focus on controlled movements with good form. Avoid deep squats and running.',
  },
  shoulder_injury: {
    name: 'Shoulder Injury',
    avoidPatterns: ['overhead_press', 'bench_press'],
    avoidMovements: ['push'],
    preferredDifficulty: 'beginner',
    preferredLocations: ['home'],
    safeExercises: ['rows', 'lateral_raises_light', 'reverse_flyes', 'face_pulls'],
    recommendations: 'Limit overhead work. Focus on pulling movements and rotator cuff exercises.',
  },
  back_pain: {
    name: 'Back Pain',
    avoidPatterns: ['heavy_deadlifts', 'forward_bending'],
    avoidMovements: ['hinge', 'squat'],
    preferredDifficulty: 'beginner',
    preferredLocations: ['home'],
    safeExercises: ['planks', 'bird_dogs', 'glute_bridges', 'superman_holds'],
    recommendations: 'Strengthen core stability. Avoid heavy bending and twisting movements.',
  },
  shoulder_pain: {
    name: 'Shoulder Pain',
    avoidPatterns: ['lateral_raises', 'pressing'],
    avoidMovements: ['push', 'isolation'],
    preferredDifficulty: 'beginner',
    preferredLocations: ['home'],
    safeExercises: ['rows', 'pull_ups_assisted', 'farmer_carries'],
    recommendations: 'Avoid overhead and lateral movements. Focus on rowing patterns.',
  },
  hip_pain: {
    name: 'Hip Pain',
    avoidPatterns: ['deep_squats', 'lunges'],
    avoidMovements: ['squat', 'carry'],
    preferredDifficulty: 'beginner',
    preferredLocations: ['home'],
    safeExercises: ['glute_bridges', 'clamshells', 'side_lying_leg_raises'],
    recommendations: 'Avoid deep squats and lunges. Focus on hip mobility and glute activation.',
  },
  tendonitis: {
    name: 'Tendonitis',
    avoidPatterns: ['heavy_loads', 'repetitive_strain'],
    avoidMovements: ['push', 'pull'],
    preferredDifficulty: 'beginner',
    preferredLocations: ['home'],
    safeExercises: ['isometric_holds', 'controlled_movements', 'mobility_work'],
    recommendations: 'Use light weights. Focus on controlled, slow movements. Avoid high reps.',
  },
  arthritis: {
    name: 'Arthritis',
    avoidPatterns: ['high_impact', 'heavy_loads'],
    avoidMovements: [],
    preferredDifficulty: 'beginner',
    preferredLocations: ['home'],
    safeExercises: ['swimming', 'cycling', 'tai_chi', 'mobility_drills'],
    recommendations: 'Focus on low-impact cardio and mobility. Avoid heavy loads and impact.',
  },
  hypertension: {
    name: 'Hypertension',
    avoidPatterns: ['heavy_straining', 'isometric_holds'],
    avoidMovements: [],
    preferredDifficulty: 'beginner',
    preferredLocations: ['home', 'gym'],
    safeExercises: ['cardio', 'light_strength', 'walking', 'yoga'],
    recommendations: 'Avoid heavy loads and isometric holds. Focus on steady cardio and light strength.',
  },
  diabetes: {
    name: 'Diabetes',
    avoidPatterns: [],
    avoidMovements: [],
    preferredDifficulty: 'beginner',
    preferredLocations: ['home', 'gym'],
    safeExercises: ['cardio', 'resistance_training', 'walking', 'cycling'],
    recommendations: 'Maintain consistent exercise. Monitor blood sugar. Avoid very intense sessions.',
  },
}

export const GOAL_CONFIGURATIONS = {
  fat_loss: {
    name: 'Fat Loss',
    repsRange: '12-15',
    setsRange: '3-4',
    restSeconds: 45,
    cardioEmphasis: 'high',
    intensityLevel: 'moderate-high',
    exerciseFrequency: '4-5 days',
    focusPatterns: ['compound', 'cardio'],
  },
  muscle_gain: {
    name: 'Muscle Gain',
    repsRange: '8-12',
    setsRange: '4-5',
    restSeconds: 90,
    cardioEmphasis: 'low',
    intensityLevel: 'high',
    exerciseFrequency: '4-5 days',
    focusPatterns: ['compound', 'isolation'],
  },
  posture: {
    name: 'Posture Correction',
    repsRange: '12-15',
    setsRange: '3-4',
    restSeconds: 60,
    cardioEmphasis: 'low',
    intensityLevel: 'low-moderate',
    exerciseFrequency: '3-4 days',
    focusPatterns: ['pull', 'core'],
  },
  rehab: {
    name: 'Rehabilitation',
    repsRange: '10-12',
    setsRange: '2-3',
    restSeconds: 120,
    cardioEmphasis: 'low',
    intensityLevel: 'low',
    exerciseFrequency: '2-3 days',
    focusPatterns: ['isolation', 'mobility'],
  },
  // Goals the profile and planner forms offer that had no settings (they silently used muscle gain).
  strength: {
    name: 'Strength',
    repsRange: '5-8',
    setsRange: '3-5',
    restSeconds: 150,
    cardioEmphasis: 'low',
    intensityLevel: 'high',
    exerciseFrequency: '3-4 days',
    focusPatterns: ['compound'],
  },
  general_fitness: {
    name: 'General Fitness',
    repsRange: '10-12',
    setsRange: '2-3',
    restSeconds: 60,
    cardioEmphasis: 'moderate',
    intensityLevel: 'moderate',
    exerciseFrequency: '3 days',
    focusPatterns: ['compound', 'isolation'],
  },
  endurance: {
    name: 'Endurance',
    repsRange: '15-20',
    setsRange: '2-3',
    restSeconds: 45,
    cardioEmphasis: 'high',
    intensityLevel: 'moderate',
    exerciseFrequency: '3-5 days',
    focusPatterns: ['compound', 'cardio'],
  },
  flexibility: {
    name: 'Flexibility',
    repsRange: '10-12',
    setsRange: '2-3',
    restSeconds: 45,
    cardioEmphasis: 'low',
    intensityLevel: 'low',
    exerciseFrequency: '3-4 days',
    focusPatterns: ['mobility'],
  },
  sports_performance: {
    name: 'Sports Performance',
    repsRange: '6-12',
    setsRange: '3-4',
    restSeconds: 90,
    cardioEmphasis: 'moderate',
    intensityLevel: 'high',
    exerciseFrequency: '5-6 days',
    focusPatterns: ['compound', 'power'],
  },
}

export const EXPERIENCE_LEVEL_CONFIG = {
  beginner: {
    difficulty: ['beginner'],
    maxSetsPerExercise: 3,
    exercisesPerDay: '5-8',
    volumeRange: 'moderate',
    intensityRange: 'low-moderate',
  },
  intermediate: {
    difficulty: ['beginner', 'intermediate'],
    maxSetsPerExercise: 4,
    exercisesPerDay: '6-10',
    volumeRange: 'high',
    intensityRange: 'moderate-high',
  },
  advanced: {
    difficulty: ['beginner', 'intermediate', 'advanced'],
    maxSetsPerExercise: 5,
    exercisesPerDay: '8-12',
    volumeRange: 'very-high',
    intensityRange: 'high',
  },
}

export const BODY_PART_SPLITS = {
  'three_day': {
    name: '3-Day Split (Full Body)',
    days: [
      {
        dayNumber: 1,
        dayName: 'Upper Body + Core',
        focusMuscles: ['chest', 'back', 'shoulders', 'arms', 'core'],
        exercisesPerMuscle: 2,
      },
      {
        dayNumber: 3,
        dayName: 'Lower Body',
        focusMuscles: ['quads', 'hamstrings', 'glutes', 'calves', 'core'],
        exercisesPerMuscle: 2,
      },
      {
        dayNumber: 5,
        dayName: 'Full Body + Conditioning',
        focusMuscles: ['chest', 'back', 'shoulders', 'legs', 'core'],
        exercisesPerMuscle: 1,
      },
    ],
  },
  'four_day': {
    name: '4-Day Split (Upper/Lower)',
    days: [
      {
        dayNumber: 1,
        dayName: 'Upper Body A',
        focusMuscles: ['chest', 'shoulders', 'arms'],
        exercisesPerMuscle: 2,
      },
      {
        dayNumber: 2,
        dayName: 'Lower Body A',
        focusMuscles: ['quads', 'glutes', 'hamstrings', 'calves'],
        exercisesPerMuscle: 2,
      },
      {
        dayNumber: 4,
        dayName: 'Upper Body B',
        focusMuscles: ['back', 'shoulders', 'arms'],
        exercisesPerMuscle: 2,
      },
      {
        dayNumber: 5,
        dayName: 'Lower Body B',
        focusMuscles: ['hamstrings', 'glutes', 'calves', 'core'],
        exercisesPerMuscle: 2,
      },
    ],
  },
  'five_day': {
    name: '5-Day Push/Pull/Legs',
    days: [
      {
        dayNumber: 1,
        dayName: 'Push (Chest/Shoulders/Triceps)',
        focusMuscles: ['chest', 'shoulders', 'triceps'],
        exercisesPerMuscle: 2,
      },
      {
        dayNumber: 2,
        dayName: 'Pull (Back/Biceps)',
        focusMuscles: ['back', 'biceps'],
        exercisesPerMuscle: 2,
      },
      {
        dayNumber: 3,
        dayName: 'Legs A (Quads/Glutes)',
        focusMuscles: ['quads', 'glutes', 'core'],
        exercisesPerMuscle: 2,
      },
      {
        dayNumber: 5,
        dayName: 'Push B (Shoulders/Triceps)',
        focusMuscles: ['shoulders', 'triceps', 'chest'],
        exercisesPerMuscle: 1,
      },
      {
        dayNumber: 6,
        dayName: 'Legs B (Hamstrings/Glutes)',
        focusMuscles: ['hamstrings', 'glutes', 'calves'],
        exercisesPerMuscle: 1,
      },
    ],
  },
}

// AI Safety: Movement Pattern Whitelist (Phase 1)
// AI can only create exercises using these patterns
export const ALLOWED_MOVEMENT_PATTERNS = [
  'push',
  'pull',
  'hinge',
  'squat',
  'rotate',
  'carry',
  'isolation',
] as const

// AI Safety: Equipment Whitelist (Phase 1)
// AI can only suggest exercises with these equipment types
export const ALLOWED_EQUIPMENT = [
  'none',
  'dumbbell',
  'barbell',
  'resistance_band',
  'machine',
  'cable',
  'kettlebell',
  'pull_up_bar',
  'bench',
] as const

export type AllowedMovementPattern = typeof ALLOWED_MOVEMENT_PATTERNS[number]
export type AllowedEquipment = typeof ALLOWED_EQUIPMENT[number]

/**
 * Validate if movement patterns are in whitelist
 */
export function validateMovementPatterns(patterns: string[]): boolean {
  return patterns.every(p => ALLOWED_MOVEMENT_PATTERNS.includes(p as AllowedMovementPattern))
}

/**
 * Validate if equipment is in whitelist
 */
export function validateEquipment(equipment: string[]): boolean {
  return equipment.every(e => ALLOWED_EQUIPMENT.includes(e as AllowedEquipment))
}
