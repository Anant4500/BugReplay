import { randomUUID } from 'node:crypto';
import { screen } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';
import { loggedIn, openPage, routes, setUpFakeApi } from '../test/open-app.tsx';

setUpFakeApi();
beforeEach(loggedIn);

const id = randomUUID();

test.each([
  ['error', `/errors/${id}`, `/api/errors/${id}`, 'Error not found'],
  ['project', `/projects/${id}/settings`, `/api/projects/${id}`, 'Project not found'],
  ['recording', `/recordings/${id}`, `/api/sessions/${id}`, 'Recording not found'],
])('the page of one %s says whether it is missing or failed', async (thing, page, api, missing) => {
  await openPage(page);
  await screen.findByRole('heading', { name: missing }, { timeout: 5000 });
  screen.getByText('It does not exist, or you do not have access to it.');
  expect(screen.getAllByRole('link', { name: 'All projects' }).length).toBeGreaterThan(0);

  routes[`GET ${api}`] = () => ({ status: 403, body: { error: 'The server says no' } });
  await openPage(page);
  await screen.findByRole('heading', { name: `This ${thing} could not be loaded` });
  screen.getByText('The server says no');
});
