import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import { Sidebar } from '../Sidebar';

function openAt(path: string) {
  const onNavigate = vi.fn();
  render(
    <MemoryRouter initialEntries={[path]}>
      <Sidebar id="sidebar" open onNavigate={onNavigate} />
    </MemoryRouter>,
  );
  const group = screen.getByRole('button', { name: 'Ledger Accounts' });
  return { group, onNavigate, isOpen: () => group.getAttribute('aria-expanded') === 'true' };
}

it('opens and closes the ledger group without leaving the page', async () => {
  const { group, onNavigate, isOpen } = openAt('/');
  expect(isOpen()).toBe(false);
  await userEvent.click(group);
  expect(isOpen()).toBe(true);
  await userEvent.click(group);
  expect(isOpen()).toBe(false);
  expect(onNavigate).not.toHaveBeenCalled();
});

it.each([
  ['Merchants Accounts', '/ledger-accounts/merchants'],
  ['Transactions', '/ledger-accounts/transactions'],
  ['Dead Letter', '/ledger-accounts/dead-letter'],
])('starts open on the %s page, with its link marked', (name, path) => {
  const { isOpen } = openAt(path);
  expect(isOpen()).toBe(true);
  expect(screen.getByRole('link', { current: 'page' }).textContent).toBe(name);
});
