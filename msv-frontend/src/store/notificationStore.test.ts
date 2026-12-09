import { bindNotificationPrefsUser, useNotificationStore } from './notificationStore';
import { AppNotification } from '../utils/notificationFeed';

jest.mock('../services/api', () => ({
  api: { put: () => Promise.resolve() },
}));

const notification = (id: string): AppNotification => ({
  id,
  title: 'Expense submitted',
  message: 'Review the report',
  timestamp: '2026-12-03T00:00:00Z',
  severity: 'info',
  read: false,
});

afterEach(() => {
  bindNotificationPrefsUser(null);
  localStorage.clear();
  sessionStorage.clear();
});

test('cleared notifications stay hidden after another poll and a new sign-in', () => {
  const cleared = notification('server-1');
  const pending = notification('inbox-expense_payment-1');
  const newNotification = notification('server-2');
  const store = useNotificationStore.getState;
  bindNotificationPrefsUser(101);
  store().mergeFromSources([cleared, pending]);
  store().dismissAllFromHeader();
  expect(store().items).toEqual([]);

  store().mergeFromSources([cleared, pending, newNotification]);
  expect(store().items).toEqual([newNotification]);

  bindNotificationPrefsUser(null);
  sessionStorage.clear();
  bindNotificationPrefsUser(101);
  store().mergeFromSources([cleared, pending, newNotification]);
  expect(store().items).toEqual([newNotification]);

  bindNotificationPrefsUser(102);
  store().mergeFromSources([cleared, pending]);
  expect(store().items).toEqual([cleared, pending]);
});

test('restores existing per-user session preferences before writing new preferences', () => {
  sessionStorage.setItem('mvs-notification-prefs:101', JSON.stringify({
    state: { headerDismissedIds: ['server-1'], readIds: ['server-2'] },
    version: 0,
  }));

  bindNotificationPrefsUser(101);
  useNotificationStore.getState().mergeFromSources([notification('server-1'), notification('server-2')]);
  expect(useNotificationStore.getState().items).toEqual([{ ...notification('server-2'), read: true }]);
});

test('keeps a dismissal from another tab on the next poll', () => {
  bindNotificationPrefsUser(101);
  const item = notification('server-1');
  useNotificationStore.getState().mergeFromSources([item]);

  const key = 'mvs-notification-prefs:101';
  const newValue = JSON.stringify({
    state: { headerDismissedIds: [item.id], readIds: [item.id] },
    version: 0,
  });
  localStorage.setItem(key, newValue);
  window.dispatchEvent(new StorageEvent('storage', { key, newValue }));

  expect(useNotificationStore.getState().headerDismissedIds).toEqual([item.id]);
  useNotificationStore.getState().mergeFromSources([item]);
  expect(useNotificationStore.getState().items).toEqual([]);
});
