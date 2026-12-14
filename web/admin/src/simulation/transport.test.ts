import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { SimulatedServer } from '../../../../mobile/lib/demo/simulation.ts';
import { simulatedSend } from './transport.ts';

describe('simulatedSend', () => {
  it('answers a GET as a JSON response', async () => {
    const send = simulatedSend(new SimulatedServer(), '0.1.0');

    const response = await send('/api/admin/dashboards', { method: 'GET' });

    assert.equal(response.status, 200);
    const body = (await response.json()) as { dashboards: { id: string }[] };
    assert.deepEqual(body.dashboards.map(d => d.id), ['demo']);
  });

  it('passes a PUT body on, and gives the problems back', async () => {
    const send = simulatedSend(new SimulatedServer(), '0.1.0');

    const response = await send('/api/admin/dashboards/Bad', { method: 'PUT', body: JSON.stringify({ id: 'Bad', name: 'Bad' }) });

    assert.equal(response.status, 400);
    const body = (await response.json()) as { problems: string[] };
    assert.ok(body.problems.length > 0);
  });

  it('a notice of the answer goes to onNotice', async () => {
    const notices: string[] = [];
    const send = simulatedSend(new SimulatedServer(), '0.1.0', notice => notices.push(notice));

    await send('/api/admin/data-folder/open', { method: 'POST' });

    assert.equal(notices.length, 1);
  });

  it('a 204 has an empty body', async () => {
    const send = simulatedSend(new SimulatedServer(), '0.1.0');

    const response = await send('/api/admin/dashboards/demo', { method: 'DELETE' });

    assert.equal(response.status, 204);
    assert.equal(await response.text(), '');
  });
});
