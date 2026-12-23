/**
 * The AI services whose plan limits the PC reads (DeskDash.Core PlanLimitsProvider), by the first part of their data
 * keys: claude.limits, codex.5h.used. The same name is the widget kind. No imports: the admin panel uses it too.
 */
export const PlanServices = {
  claude: { name: 'Claude', program: 'Claude Code' },
  codex: { name: 'Codex', program: 'the Codex CLI' },
  opencode: { name: 'OpenCode', program: 'OpenCode' },
} as const;

export type PlanService = keyof typeof PlanServices;

/** The service a data key is about; undefined for any other data. */
export function planServiceOf(key: string | undefined): PlanService | undefined {
  const service = key?.split('.', 1)[0];
  return key?.includes('.') && Object.prototype.hasOwnProperty.call(PlanServices, service!) ? (service as PlanService) : undefined;
}

/** Whether the key has all limits of a plan together (the object the widget made for it takes). */
export const isPlanLimitsKey = (key: string): boolean => planServiceOf(key) !== undefined && key.endsWith('.limits');
