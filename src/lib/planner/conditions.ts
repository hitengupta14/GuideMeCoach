/** The one list of conditions shared by the forms, the API and the safety rules. */
export const PLANNER_CONDITIONS = [
  { id: 'lower_back_pain', label: 'Lower Back Pain / Disc Issues', joints: ['lower_back', 'hip'] },
  { id: 'knee_pain', label: 'Knee Pain / Arthritis', joints: ['knee', 'hip'] },
  { id: 'shoulder_pain', label: 'Shoulder Issues / Rotator Cuff', joints: ['shoulder', 'elbow', 'wrist'] },
  { id: 'elbow_pain', label: 'Elbow Pain (Tennis/Golfers Elbow)', joints: ['elbow', 'wrist'] },
  { id: 'wrist_strain', label: 'Wrist Strain / Carpal Tunnel', joints: ['wrist'] },
  { id: 'hip_issues', label: 'Hip Issues / Arthritis', joints: ['hip', 'knee'] },
  { id: 'ankle_problems', label: 'Ankle Issues / Instability', joints: ['ankle', 'knee'] },
  { id: 'neck_pain', label: 'Neck Pain / Cervical Issues', joints: ['neck', 'shoulder'] },
  // Used by the planner questionnaire and by older saved profiles.
  { id: 'back_pain', label: 'Back Pain', joints: ['lower_back'] },
  { id: 'shoulder_injury', label: 'Shoulder Injury', joints: ['shoulder'] },
  { id: 'hip_pain', label: 'Hip Pain', joints: ['hip'] },
  { id: 'tendonitis', label: 'Tendonitis', joints: [] },
  { id: 'arthritis', label: 'Arthritis', joints: [] },
  { id: 'hypertension', label: 'High Blood Pressure', joints: [] },
  { id: 'diabetes', label: 'Diabetes', joints: [] },
  { id: 'other', label: 'Another condition', joints: [] },
] as const satisfies ReadonlyArray<{ id: string; label: string; joints: readonly string[] }>

/** Conditions offered on the profile's medical form. */
export const PROFILE_CONDITIONS = PLANNER_CONDITIONS.slice(0, 8)
