import { randomUUID } from 'node:crypto';
import type { Project } from '@bugreplay/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test } from 'vitest';
import { calls, loggedIn, openPage, routes, setUpFakeApi, user } from '../test/open-app.tsx';

setUpFakeApi();

const id = randomUUID();
const path = `/api/projects/${id}`;
const teammate = { userId: randomUUID(), email: 'ben@example.test', role: 'member' as const };
let project: Project;

/** A small fake of the project API that remembers changes. */
function serveProject(role: Project['role']) {
  const me = { userId: user.id, email: user.email, role };
  const other = { ...teammate, role: role === 'owner' ? ('member' as const) : ('owner' as const) };
  project = {
    id,
    name: 'My shop',
    role,
    publicKey: 'pk_first',
    allowedOrigins: ['https://shop.test'],
    emailAlerts: role === 'owner',
    members: [me, other],
  };
  const reply = (status = 200) => ({ status, body: project });
  routes[`GET ${path}`] = () => reply();
  routes[`PATCH ${path}`] = ({ body }) => {
    project = { ...project, ...(body as Partial<Project>) };
    return reply();
  };
  routes[`POST ${path}/rotate-key`] = () => {
    project = { ...project, publicKey: 'pk_second' };
    return reply();
  };
}

beforeEach(() => loggedIn());

const click = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));

test('creating a project opens it', async () => {
  serveProject('owner');
  routes['POST /api/projects'] = ({ body }) => {
    project = { ...project, ...(body as { name: string }) };
    return { status: 201, body: project };
  };
  await openPage('/');
  await screen.findByText(/You have no projects yet/);
  await userEvent.type(screen.getByLabelText('Name'), '  New shop ');
  await click('Create project');
  await screen.findByRole('heading', { name: 'Settings', level: 1 });
  expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('New shop');
  screen.getByText('pk_first');
});

test('the key is replaced only after confirming', async () => {
  serveProject('owner');
  await openPage(`/projects/${id}/settings`);
  await click('Replace key');
  screen.getByText(/stops working at once/);
  await click('Keep current key');
  expect(calls).not.toContain(`POST ${path}/rotate-key`);

  await click('Replace key');
  await click('Replace it now');
  await screen.findByText('pk_second');
  // The code to copy must never keep the old key.
  expect(screen.getByLabelText('Code for your website').textContent).toContain("'pk_second'");
  expect(screen.queryByText('pk_first')).toBeNull();
});

test('websites are checked, added in the saved form, and removed', async () => {
  serveProject('owner');
  await openPage(`/projects/${id}/settings`);
  const section = within(await screen.findByRole('region', { name: 'Allowed websites' }));
  const input = section.getByLabelText('Website address');

  await userEvent.type(input, 'https://new.test/cart');
  await click('Add website');
  await section.findByText(/without a path/);
  expect(calls).not.toContain(`PATCH ${path}`);

  await userEvent.clear(input);
  await userEvent.type(input, 'https://New.test/');
  await click('Add website');
  await section.findByText('https://new.test');
  expect(project.allowedOrigins).toEqual(['https://shop.test', 'https://new.test']);

  await click('Remove https://shop.test');
  await section.findByText('https://new.test');
  expect(project.allowedOrigins).toEqual(['https://new.test']);
});

test('adding an unknown email shows why and keeps the text', async () => {
  serveProject('owner');
  const message = 'No account uses this email. Ask them to register first';
  routes[`POST ${path}/members`] = () => ({
    status: 404,
    body: { error: message, code: 'user_not_found', fields: { email: message } },
  });
  await openPage(`/projects/${id}/settings`);
  await userEvent.type(await screen.findByLabelText('Email'), 'nobody@example.test');
  await click('Add member');
  await screen.findByText(message);
  expect(screen.getByLabelText<HTMLInputElement>('Email').value).toBe('nobody@example.test');
});

test('a member sees the project without any controls to change it', async () => {
  serveProject('member');
  await openPage(`/projects/${id}/settings`);
  await screen.findByText('pk_first');
  screen.getByText('https://shop.test');
  const buttons = screen.getAllByRole('button').map((button) => button.textContent);
  expect(buttons).toEqual(['Menu', 'Log out', 'Copy key', 'Copy code', 'Leave project']);
  expect(screen.queryAllByRole('textbox')).toEqual([]);
});

test('a project is deleted only after typing its name', async () => {
  serveProject('owner');
  routes[`DELETE ${path}`] = () => ({ status: 204 });
  await openPage(`/projects/${id}/settings`);
  const field = await screen.findByLabelText(`Type “${project.name}” to confirm`);
  const button = screen.getByRole('button', { name: 'Delete project' });
  await userEvent.type(field, 'something else');
  await userEvent.click(button);
  await screen.findByText('This is not the name of this project');
  expect(calls).not.toContain(`DELETE ${path}`);

  await userEvent.clear(field);
  await userEvent.type(field, project.name);
  await userEvent.click(button);
  await screen.findByRole('heading', { name: 'Projects' });
  expect(calls).toContain(`DELETE ${path}`);
});

test('email alerts can be switched, and a failure keeps the old setting', async () => {
  serveProject('member');
  routes[`PATCH ${path}/alerts`] = ({ body }) => {
    project = { ...project, ...(body as Partial<Project>) };
    return { status: 200, body: project };
  };
  await openPage(`/projects/${id}/settings`);
  const find = () => screen.findByRole<HTMLInputElement>('checkbox', { name: /Email me/ });
  expect((await find()).checked).toBe(false);
  await userEvent.click(await find());
  await waitFor(async () => expect((await find()).checked).toBe(true));

  routes[`PATCH ${path}/alerts`] = () => ({
    status: 500,
    body: { error: 'Internal server error' },
  });
  await userEvent.click(await find());
  expect((await screen.findByRole('alert')).textContent).toBe('Internal server error');
  expect((await find()).checked).toBe(true);
});

test('leaving shows an error if it fails, and goes to the list if it works', async () => {
  serveProject('member');
  const leave = `DELETE ${path}/members/${user.id}`;
  routes[leave] = () => ({ status: 500, body: { error: 'Internal server error' } });
  await openPage(`/projects/${id}/settings`);
  await click('Leave project');
  await click('Leave now');
  expect((await screen.findByRole('alert')).textContent).toBe('Internal server error');

  routes[leave] = () => ({ status: 204 });
  await click('Leave now');
  await screen.findByRole('heading', { name: 'Projects' });
});

test('a missing or private project says so without repeating the request', async () => {
  await openPage(`/projects/${id}/settings`);
  await screen.findByRole('heading', { name: 'Project not found' });
  expect(calls.filter((call) => call === `GET ${path}`)).toHaveLength(1);
});
