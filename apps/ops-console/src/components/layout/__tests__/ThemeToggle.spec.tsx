import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { ThemeToggle } from '../ThemeToggle';

/** jsdom has no media queries: say what the system prefers. */
function systemPrefersDark(matches: boolean) {
  vi.stubGlobal('matchMedia', () => ({ matches }));
}

const currentTheme = () => document.documentElement.dataset.theme;

beforeEach(() => localStorage.clear());

it.each([
  [true, 'dark'],
  [false, 'light'],
])('starts with the system setting (dark: %s)', (prefersDark, expected) => {
  systemPrefersDark(prefersDark);
  render(<ThemeToggle />);
  expect(currentTheme()).toBe(expected);
});

it('switches, and remembers the choice on the next visit', async () => {
  systemPrefersDark(true);
  const { unmount } = render(<ThemeToggle />);
  await userEvent.click(screen.getByRole('button', { name: 'Switch to light mode' }));
  expect(currentTheme()).toBe('light');

  unmount();
  render(<ThemeToggle />);
  expect(currentTheme()).toBe('light');
  screen.getByRole('button', { name: 'Switch to dark mode' });
});
