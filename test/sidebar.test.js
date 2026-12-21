import assert from 'node:assert/strict';
import { GeminiAutomator } from '../src/automator.js';
import { SidebarController } from '../src/sidebar.js';

function createConversationItem({ id, title, pinnedMode = 'none', hasCheckboxSpan = false }) {
  const link = {
    getAttribute: (attr) => (attr === 'href' ? `/u/0/app/${id}?hl=vi` : null)
  };
  const titleEl = { textContent: title };
  const pinSpan = { textContent: pinnedMode === 'new' ? 'push_pin' : 'more_vert' };

  return {
    parentElement: null,
    querySelector(sel) {
      if (sel === GeminiAutomator.SELECTORS.CHAT_LINK) return link;
      if (sel === GeminiAutomator.SELECTORS.CHAT_TITLE) return titleEl;
      if (sel.includes('push_pin')) return pinnedMode === 'legacy' ? {} : null;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === 'span[aria-hidden="true"]') {
        const spans = [];
        if (hasCheckboxSpan) spans.push({ textContent: '' });
        spans.push(pinSpan);
        return spans;
      }
      return [];
    }
  };
}

function setupMockDocument({ items = [], legacyList = null, selectAllCb = null } = {}) {
  const nav = { tagName: 'NAV' };
  items.forEach(item => { item.parentElement = nav; });

  globalThis.document = {
    querySelector(sel) {
      if (sel === GeminiAutomator.SELECTORS.SIDEBAR_LIST) return legacyList;
      if (sel === GeminiAutomator.SELECTORS.CHAT_ITEM) return items[0] || null;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === GeminiAutomator.SELECTORS.CHAT_ITEM) return items;
      if (sel === '.gemini-qol-checkbox-container input[type="checkbox"]') return [];
      return [];
    },
    getElementById(id) {
      if (id === 'qol-toolbar-select-all-cb') return selectAllCb;
      return null;
    }
  };
  return nav;
}

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ ${name}\n    ${err.message}`);
    failed++;
  }
}

console.log('=== Running Sidebar & Automator Unit Tests ===\n');

test('getSidebarList prefers legacy SIDEBAR_LIST selector when present', () => {
  const legacy = { tagName: 'CONVERSATIONS-LIST' };
  const item = createConversationItem({ id: 'abc1', title: 'Test' });
  setupMockDocument({ items: [item], legacyList: legacy });
  assert.equal(GeminiAutomator.getSidebarList(), legacy);
});

test('getSidebarList falls back to first chat item parentElement (<nav>)', () => {
  const item = createConversationItem({ id: 'abc1', title: 'Test' });
  const nav = setupMockDocument({ items: [item], legacyList: null });
  assert.equal(GeminiAutomator.getSidebarList(), nav);
});

test('getSidebarList returns null when neither list nor items exist', () => {
  setupMockDocument({ items: [], legacyList: null });
  assert.equal(GeminiAutomator.getSidebarList(), null);
});

test('isConversationPinned detects current span push_pin icon', () => {
  const item = createConversationItem({ id: 'p1', title: 'Pinned', pinnedMode: 'new' });
  assert.equal(GeminiAutomator.isConversationPinned(item), true);
});

test('isConversationPinned detects legacy mat-icon push_pin', () => {
  const item = createConversationItem({ id: 'p2', title: 'Legacy Pinned', pinnedMode: 'legacy' });
  assert.equal(GeminiAutomator.isConversationPinned(item), true);
});

test('isConversationPinned ignores "push_pin" in conversation title text', () => {
  const item = createConversationItem({ id: 'u1', title: 'How push_pin works', pinnedMode: 'none' });
  assert.equal(GeminiAutomator.isConversationPinned(item), false);
});

test('getChatIdFromItem and getChatTitleFromItem extract ID and title cleanly', () => {
  const item = createConversationItem({ id: 'f07ee4153d28314d', title: 'Kirchhoff', hasCheckboxSpan: true });
  assert.equal(GeminiAutomator.getChatIdFromItem(item), 'f07ee4153d28314d');
  assert.equal(GeminiAutomator.getChatTitleFromItem(item), 'Kirchhoff');
});

test('handleToggleAll cycles none -> unpinned -> all -> none', () => {
  const items = [
    createConversationItem({ id: 'pin1', title: 'Pinned 1', pinnedMode: 'new' }),
    createConversationItem({ id: 'u1', title: 'Unpinned 1', pinnedMode: 'none' }),
    createConversationItem({ id: 'u2', title: 'Unpinned 2', pinnedMode: 'none' })
  ];
  const cb = { checked: false, indeterminate: false, disabled: false, dataset: {} };
  setupMockDocument({ items, selectAllCb: cb });
  SidebarController.selectedChats.clear();
  SidebarController.isDeleting = false;

  // Click 1: unpinned only
  SidebarController.handleToggleAll();
  assert.deepEqual([...SidebarController.selectedChats.keys()], ['u1', 'u2']);
  assert.equal(cb.dataset.selectState, 'unpinned');
  assert.equal(cb.checked, false);
  assert.equal(cb.indeterminate, false);

  // Click 2: all including pinned
  SidebarController.handleToggleAll();
  assert.equal(SidebarController.selectedChats.size, 3);
  assert.equal(SidebarController.selectedChats.has('pin1'), true);
  assert.equal(cb.dataset.selectState, 'all');
  assert.equal(cb.checked, true);
  assert.equal(cb.indeterminate, false);

  // Click 3: none
  SidebarController.handleToggleAll();
  assert.equal(SidebarController.selectedChats.size, 0);
  assert.equal(cb.dataset.selectState, 'none');
  assert.equal(cb.checked, false);
  assert.equal(cb.indeterminate, false);
});

test('handleToggleAll with partial manual selection selects unpinned first', () => {
  const items = [
    createConversationItem({ id: 'pin1', title: 'Pinned 1', pinnedMode: 'new' }),
    createConversationItem({ id: 'u1', title: 'Unpinned 1', pinnedMode: 'none' }),
    createConversationItem({ id: 'u2', title: 'Unpinned 2', pinnedMode: 'none' })
  ];
  const cb = { checked: false, indeterminate: false, disabled: false, dataset: {} };
  setupMockDocument({ items, selectAllCb: cb });
  SidebarController.selectedChats.clear();
  SidebarController.selectedChats.set('u1', 'Unpinned 1');

  SidebarController.handleToggleAll();
  assert.deepEqual([...SidebarController.selectedChats.keys()], ['u1', 'u2']);
  assert.equal(cb.dataset.selectState, 'unpinned');
});

test('handleToggleAll with zero pinned chats cycles none -> all -> none', () => {
  const items = [
    createConversationItem({ id: 'u1', title: 'Unpinned 1', pinnedMode: 'none' }),
    createConversationItem({ id: 'u2', title: 'Unpinned 2', pinnedMode: 'none' })
  ];
  const cb = { checked: false, indeterminate: false, disabled: false, dataset: {} };
  setupMockDocument({ items, selectAllCb: cb });
  SidebarController.selectedChats.clear();

  SidebarController.handleToggleAll();
  assert.equal(SidebarController.selectedChats.size, 2);
  assert.equal(cb.dataset.selectState, 'all');
  assert.equal(cb.checked, true);

  SidebarController.handleToggleAll();
  assert.equal(SidebarController.selectedChats.size, 0);
  assert.equal(cb.dataset.selectState, 'none');
  assert.equal(cb.checked, false);
});

console.log(`\n=== Test Results: ${passed} passed, ${failed} failed ===`);
if (failed > 0) process.exit(1);
