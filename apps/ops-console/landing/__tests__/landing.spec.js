import { readFileSync } from 'node:fs';
import { beforeEach, expect, it, vi } from 'vitest';
import { ar } from '../ar.js';

const html = readFileSync('index.html', 'utf8');
const root = document.documentElement;
const button = (id) => document.getElementById(id);
const title = () => document.getElementById('overview-title').textContent.trim();

/** Loads the page's HTML, then runs its script, as a visit does. */
async function visit(language) {
  const page = new DOMParser().parseFromString(html, 'text/html');
  document.head.innerHTML = page.head.innerHTML;
  document.body.innerHTML = page.body.innerHTML;
  root.lang = language; // what public/landing-language.js decides
  root.dataset.theme = 'light';
  vi.resetModules();
  await import('../landing.js');
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});

it('has an Arabic text for every name in the page, and no unused ones', () => {
  const names = [...html.matchAll(/data-i18n(?:-label|-content)?="([^"]+)"/g)].map((m) => m[1]);
  const used = new Set([...names, 'theme.light', 'theme.dark']);
  expect([...used].sort()).toEqual(Object.keys(ar).sort());
});

it('leaves no visible English text without a name', async () => {
  await visit('ar');
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const left = [];
  while (walker.nextNode()) {
    const text = walker.currentNode.textContent.trim();
    if (/[a-z]/i.test(text) && !/\p{Script=Arabic}/u.test(text)) left.push(text);
  }
  expect(left).toEqual(['PayOps', 'English', 'PayOps Platform', 'PayOps']);
});

it('switches to Arabic and back, and saves the choice for both pages', async () => {
  await visit('en');
  const english = title();

  button('language-toggle').click();
  expect([root.lang, root.dir, title()]).toEqual(['ar', 'rtl', ar['hero.title']]);
  expect(button('theme-toggle').title).toBe(ar['theme.dark']);
  expect(localStorage.getItem('language')).toBe('ar');

  button('language-toggle').click();
  expect([root.lang, root.dir, title()]).toEqual(['en', 'ltr', english]);
  expect(localStorage.getItem('language')).toBe('en');
});
