import { simulatedAnswer } from '../../../../mobile/lib/demo/simulated-api.ts';
import type { SimulatedServer } from '../../../../mobile/lib/demo/simulation.ts';

/** The panel's requests answered by the simulated server, as responses of the real one (see edition.ts). */
export function simulatedSend(server: SimulatedServer, version: string, onNotice?: (notice: string) => void) {
  return async (path: string, init: RequestInit = {}): Promise<Response> => {
    const body = typeof init.body === 'string' && init.body !== '' ? (JSON.parse(init.body) as unknown) : undefined;
    const answer = simulatedAnswer(server, init.method ?? 'GET', path, body, { version });
    if (answer.notice) onNotice?.(answer.notice);
    if (answer.body === undefined) return new Response(null, { status: answer.status });
    return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { 'Content-Type': 'application/json' } });
  };
}
