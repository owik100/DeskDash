/**
 * The AI services whose plan limits the PC reads (DeskDash.Core PlanLimitsProvider), by the first part of their data
 * keys: claude.limits, codex.5h.used. The same name is the widget kind. `limits`: what its plans usually have, shown
 * empty until the first reading (Codex: one on the free plan, else two). No imports: the admin panel uses it too.
 */
export const PlanServices = {
  claude: { name: 'Claude', program: 'Claude Code', limits: ['5h', '7d'] },
  codex: { name: 'Codex', program: 'the Codex CLI', limits: ['limit'] },
  opencode: { name: 'OpenCode', program: 'OpenCode', limits: ['5h', '7d', '30d'] },
} as const;

export type PlanService = keyof typeof PlanServices;

/** The service a data key is about; undefined for any other data. */
export function planServiceOf(key: string | undefined): PlanService | undefined {
  const service = key?.split('.', 1)[0];
  return key?.includes('.') && Object.prototype.hasOwnProperty.call(PlanServices, service!) ? (service as PlanService) : undefined;
}

/** Whether the key has all limits of a plan together (the object the widget made for it takes). */
export const isPlanLimitsKey = (key: string): boolean => planServiceOf(key) !== undefined && key.endsWith('.limits');
