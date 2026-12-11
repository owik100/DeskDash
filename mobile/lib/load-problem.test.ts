import assert from 'node:assert/strict';
import { test } from 'node:test';

import { loadProblem } from './load-problem.ts';

test('a PC that does not answer is named by its address, with what to check on the network', () => {
  const problem = loadProblem('Network request failed', true, 'http://192.168.0.102:5267');

  assert.equal(problem.title, "Can't reach your PC at 192.168.0.102:5267");
  assert.match(problem.detail, /same network/);
  assert.match(problem.detail, /change it here/);
});

test('on localhost the cable is what to check, not the network', () => {
  const problem = loadProblem('No answer within 8 s', true, 'http://localhost:5267');

  assert.equal(problem.title, "Can't reach your PC at localhost:5267");
  assert.match(problem.detail, /cable/);
  assert.match(problem.detail, /I'm connecting with a USB cable/);
  assert.doesNotMatch(problem.detail, /same network/);
});

test("the server's own error is shown as it is", () => {
  const problem = loadProblem('The dashboard file is not valid JSON', false, 'http://192.168.0.102:5267');

  assert.equal(problem.title, 'Could not load the dashboard');
  assert.match(problem.detail, /^The dashboard file is not valid JSON\. /);
});
