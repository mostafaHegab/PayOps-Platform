import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it } from 'vitest';
import { setLanguage } from '../../../i18n/language';
import { LanguageToggle } from '../LanguageToggle';
import { Sidebar } from '../Sidebar';

afterEach(() => act(() => setLanguage('en')));

const page = document.documentElement;

it('switches the texts, the direction and the title, and remembers the choice', async () => {
  render(
    <MemoryRouter>
      <LanguageToggle />
      <Sidebar id="sidebar" open onNavigate={() => {}} />
    </MemoryRouter>,
  );
  expect([page.lang, page.dir]).toEqual(['en', 'ltr']);

  await userEvent.click(screen.getByRole('button', { name: 'العربية' }));

  expect([page.lang, page.dir]).toEqual(['ar', 'rtl']);
  expect(document.title).toContain('لوحة التحكم');
  expect(localStorage.getItem('language')).toBe('ar');
  screen.getByRole('link', { name: 'المساعد الذكي' });

  await userEvent.click(screen.getByRole('button', { name: 'English' }));

  expect([page.lang, page.dir]).toEqual(['en', 'ltr']);
  screen.getByRole('link', { name: 'AI Copilot' });
});
