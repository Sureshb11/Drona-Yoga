/**
 * Features whose UI exists before their backend. Actions for these render disabled with an
 * explanation (see <PlannedAction>), never wired to fake behaviour. Phases follow docs/ROADMAP.md.
 */
export const PLANNED = {
  auth: { phase: 2, feature: "Accounts and sign-in" },
  people: { phase: 2, feature: "User management" },
  email: { phase: 2, feature: "Email delivery" },
  scheduling: { phase: 3, feature: "Batch and schedule management" },
  payments: { phase: 4, feature: "Payments" },
  classroom: { phase: 5, feature: "Live video" },
  communication: { phase: 6, feature: "Messaging and materials" },
  admin: { phase: 7, feature: "Admin configuration" },
} as const;

export type PlannedFeature = keyof typeof PLANNED;

export function plannedReason(feature: PlannedFeature): string {
  const { phase, feature: name } = PLANNED[feature];
  return `${name} arrives in roadmap Phase ${phase}. This preview uses development data.`;
}
