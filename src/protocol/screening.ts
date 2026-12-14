// Before a guided test: health screening and "are you fresh?" checks.
// Rules from docs/decisions.md and the literature review (warnings table):
//  - the Q-AAP+ / PAR-Q+ itself is NOT reproduced (licence): the user fills the
//    official form and attests it here;
//  - diagnosed irregular rhythm, pacemaker/ICD, heart transplant → thresholds are not
//    computed (DFA-α1 assumes a normal sinus rhythm; never validated there);
//  - heart disease, HR/rhythm-affecting drugs (beta-blockers, GLP-1 agonists…),
//    diabetes/hypertension, pregnancy, age < 18 or > 70 → computed but labelled
//    "not validated for you";
//  - illness/fever in the last week → no test;
//  - hard session in the last 48 h or exercise earlier today → HRVT1 likely reads low.

export interface HealthAnswers {
  /** Filled the official Q-AAP+/PAR-Q+: all NO, or cleared by a health professional. */
  attested: boolean
  rhythm: boolean
  drugs: boolean
  condition: boolean
  pregnant: boolean
}

export interface Readiness {
  sick: boolean
  hardSession48h: boolean
  exercisedToday: boolean
}

export type Caution = 'rhythm' | 'notValidated' | 'fatigue'
export type Blocker = 'attest' | 'sick'

export const emptyHealth: HealthAnswers = { attested: false, rhythm: false, drugs: false, condition: false, pregnant: false }
export const emptyReadiness: Readiness = { sick: false, hardSession48h: false, exercisedToday: false }

export function assess(h: HealthAnswers, r: Readiness, age?: number): { blockers: Blocker[]; cautions: Caution[] } {
  const blockers: Blocker[] = []
  if (!h.attested) blockers.push('attest')
  if (r.sick) blockers.push('sick')
  const cautions: Caution[] = []
  if (h.rhythm) cautions.push('rhythm')
  if (h.drugs || h.condition || h.pregnant || (age !== undefined && (age < 18 || age > 70))) cautions.push('notValidated')
  if (r.hardSession48h || r.exercisedToday) cautions.push('fatigue')
  return { blockers, cautions }
}
