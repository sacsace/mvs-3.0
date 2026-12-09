import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { ensureI18nLanguage } from './locales/i18n';
import en from './locales/en';
import { useStore } from './store';
import { APPEARANCE_CHANGED_EVENT, SESSION_EXPIRED_EVENT } from './utils/uiEvents';

afterEach(() => {
  window.history.replaceState(null, '', '/');
  useStore.getState().logout();
});

test('renders login screen', async () => {
  await ensureI18nLanguage('en');
  render(<App />);
  const submitButton = await screen.findByRole('button', { name: en.translation.login.loginButton });
  expect(submitButton).toBeInTheDocument();
});

test('applies an appearance change without remounting the current form', async () => {
  await ensureI18nLanguage('en');
  window.history.replaceState(null, '', '/login');
  useStore.setState({
    user: { id: 1, userid: 'tester', username: 'Test User', email: 'test@example.invalid', role: 'user', tenant_id: 1, company_id: 1 },
  });
  render(<App />);
  const username = await screen.findByRole('textbox', { name: en.translation.login.userID });
  fireEvent.change(username, { target: { value: 'unsaved-user' } });

  act(() => window.dispatchEvent(new CustomEvent(APPEARANCE_CHANGED_EVENT, { detail: 'dark' })));

  expect(document.documentElement).toHaveAttribute('data-app-theme', 'dark');
  expect(screen.getByRole('textbox', { name: en.translation.login.userID })).toBe(username);
  expect(username).toHaveValue('unsaved-user');
});

test('navigates to login inside the application when the session expires', async () => {
  await ensureI18nLanguage('en');
  window.history.replaceState(null, '', '/legal/terms');
  render(<App />);

  act(() => window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT)));

  expect(await screen.findByRole('button', { name: en.translation.login.loginButton })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/login');
});
