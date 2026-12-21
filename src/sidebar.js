import { i18n } from './i18n.js';
import { GeminiAutomator } from './automator.js';
import { Logger } from './logger.js';

/**
 * Manages sidebar toolbar injection, per-row checkboxes, 3-state selection,
 * history loading, and bulk deletion.
 */
export const SidebarController = {
  selectedChats: new Map(),
  isDeleting: false,

  injectSidebarToolbar({ onAfterDelete } = {}) {
    const list = GeminiAutomator.getSidebarList();
    if (!list) return;

    const existingToolbar = document.querySelector('.gemini-qol-sidebar-toolbar');

    // If toolbar exists, check if it is right before the current list (e.g. list recreated)
    if (existingToolbar) {
      if (existingToolbar.nextElementSibling === list) {
        return;
      }
      existingToolbar.remove();
    }

    const toolbar = document.createElement('div');
    toolbar.className = 'gemini-qol-sidebar-toolbar';
    toolbar.innerHTML = `
      <div class="qol-toolbar-left">
        <label class="qol-toolbar-select-all-container">
          <input type="checkbox" id="qol-toolbar-select-all-cb">
          <span class="qol-toolbar-custom-cb"></span>
          <span class="qol-toolbar-label">${i18n.t('selectAll')}</span>
        </label>
        <button class="qol-toolbar-link-btn" id="qol-toolbar-load-all-btn" title="${i18n.t('loadAll')}">${i18n.t('loadAll')}</button>
        <span class="qol-toolbar-status" id="qol-toolbar-status-text"></span>
      </div>
      <div class="qol-toolbar-right">
        <button class="qol-toolbar-btn-delete" id="qol-toolbar-delete-btn" disabled title="${i18n.t('deleteSelected')}" aria-label="${i18n.t('deleteSelected')}">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
          </svg>
        </button>
      </div>
      <div class="qol-toolbar-progress-container" id="qol-toolbar-progress-wrap">
        <div class="qol-toolbar-progress-bar" id="qol-toolbar-progress-bar"></div>
      </div>
    `;

    list.parentNode.insertBefore(toolbar, list);

    toolbar.querySelector('#qol-toolbar-select-all-cb').addEventListener('change', () => {
      this.handleToggleAll();
    });
    toolbar.querySelector('#qol-toolbar-delete-btn').addEventListener('click', () => {
      this.handleBulkDelete({ onAfterDelete });
    });
    toolbar.querySelector('#qol-toolbar-load-all-btn').addEventListener('click', () => {
      this.handleLoadAll();
    });

    this.updateToolbarUI();
  },

  injectCheckbox(item) {
    const status = item.dataset.qolStatus;
    if (status === 'injected' || status === 'deleting' || status === 'deleted' || item.classList.contains('qol-has-checkbox')) return;

    const chatId = GeminiAutomator.getChatIdFromItem(item);
    if (!chatId) return;

    const container = document.createElement('label');
    container.className = 'gemini-qol-checkbox-container';
    container.dataset.chatId = chatId;
    container.addEventListener('click', (e) => e.stopPropagation());

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = this.selectedChats.has(chatId);

    checkbox.addEventListener('change', (e) => {
      const title = GeminiAutomator.getChatTitleFromItem(item);

      if (e.target.checked) {
        this.selectedChats.set(chatId, title);
      } else {
        this.selectedChats.delete(chatId);
      }
      this.updateToolbarUI();
    });

    const customCheckbox = document.createElement('span');
    customCheckbox.className = 'gemini-qol-custom-checkbox';

    container.appendChild(checkbox);
    container.appendChild(customCheckbox);

    item.insertBefore(container, item.firstChild);
    item.classList.add('qol-has-checkbox');
    item.dataset.qolStatus = 'injected';
  },

  // 3-state cycle: unpinned only -> all (including pinned) -> none
  handleToggleAll() {
    const items = Array.from(document.querySelectorAll(GeminiAutomator.SELECTORS.CHAT_ITEM));
    const entries = items
      .map(item => ({
        item,
        id: GeminiAutomator.getChatIdFromItem(item),
        pinned: GeminiAutomator.isConversationPinned(item)
      }))
      .filter(entry => !!entry.id);

    if (entries.length === 0) return;

    const unpinnedEntries = entries.filter(entry => !entry.pinned);
    const pinnedEntries = entries.filter(entry => entry.pinned);

    const allUnpinnedSelected = unpinnedEntries.length > 0 && unpinnedEntries.every(entry => this.selectedChats.has(entry.id));
    const allPinnedSelected = pinnedEntries.length === 0 || pinnedEntries.every(entry => this.selectedChats.has(entry.id));

    if (unpinnedEntries.length > 0 && !allUnpinnedSelected) {
      // Step 1: check all unpinned chats only
      this.selectedChats.clear();
      unpinnedEntries.forEach(({ item, id }) => {
        this.selectedChats.set(id, GeminiAutomator.getChatTitleFromItem(item));
      });
    } else if (!allPinnedSelected) {
      // Step 2: check pinned chats as well
      entries.forEach(({ item, id }) => {
        if (!this.selectedChats.has(id)) {
          this.selectedChats.set(id, GeminiAutomator.getChatTitleFromItem(item));
        }
      });
    } else {
      // Step 3: uncheck all
      this.selectedChats.clear();
    }

    this.updateToolbarUI();
  },

  async handleLoadAll() {
    const loadBtn = document.getElementById('qol-toolbar-load-all-btn');
    if (!loadBtn) return;

    loadBtn.disabled = true;
    loadBtn.textContent = `${i18n.t('loading')}...`;

    await GeminiAutomator.loadAllChats((count) => {
      loadBtn.textContent = `${i18n.t('loading')} (${count})...`;
    });

    loadBtn.textContent = i18n.t('loadedAll');
    GeminiAutomator.scrollSidebarToTop();

    await GeminiAutomator.wait(1500);
    loadBtn.style.display = 'none';
  },

  async handleBulkDelete({ onAfterDelete } = {}) {
    if (this.selectedChats.size === 0 || this.isDeleting) return;

    const confirmAction = confirm(i18n.t('confirmDelete').replace('{count}', this.selectedChats.size));
    if (!confirmAction) return;

    this.isDeleting = true;
    this.updateToolbarUI();

    const progressWrap = document.getElementById('qol-toolbar-progress-wrap');
    const progressBar = document.getElementById('qol-toolbar-progress-bar');
    const selectAllCb = document.getElementById('qol-toolbar-select-all-cb');

    if (progressWrap) progressWrap.style.display = 'block';

    const chatIds = Array.from(this.selectedChats.keys());
    const total = chatIds.length;
    let adaptiveCooldown = 50;

    for (let i = 0; i < total; i++) {
      const chatId = chatIds[i];
      if (progressBar) progressBar.style.width = `${(i / total) * 100}%`;

      try {
        const elapsed = await GeminiAutomator.deleteConversation(chatId);
        this.selectedChats.delete(chatId);

        if (elapsed > 1000) {
          adaptiveCooldown = Math.min(adaptiveCooldown + 25, 200);
        } else if (elapsed < 300) {
          adaptiveCooldown = Math.max(adaptiveCooldown - 15, 30);
        }
      } catch (err) {
        Logger.error('Sidebar', `Deletion failed for ${chatId}: ${err.message}`);
      }

      this.updateToolbarUI();
      await GeminiAutomator.wait(adaptiveCooldown);
    }

    if (progressBar) progressBar.style.width = '100%';
    await GeminiAutomator.wait(200);

    await GeminiAutomator.cleanupOverlaysAndScrollLocks();

    if (progressWrap) progressWrap.style.display = 'none';
    if (progressBar) progressBar.style.width = '0%';

    this.isDeleting = false;
    if (selectAllCb) selectAllCb.checked = false;
    this.updateToolbarUI();
    onAfterDelete?.();
  },

  updateToolbarUI() {
    const selectAllCb = document.getElementById('qol-toolbar-select-all-cb');
    const statusText = document.getElementById('qol-toolbar-status-text');
    const deleteBtn = document.getElementById('qol-toolbar-delete-btn');
    const loadAllBtn = document.getElementById('qol-toolbar-load-all-btn');

    const items = Array.from(document.querySelectorAll(GeminiAutomator.SELECTORS.CHAT_ITEM));
    const entries = items
      .map(item => ({
        id: GeminiAutomator.getChatIdFromItem(item),
        pinned: GeminiAutomator.isConversationPinned(item)
      }))
      .filter(entry => !!entry.id);

    const unpinnedEntries = entries.filter(entry => !entry.pinned);
    const pinnedEntries = entries.filter(entry => entry.pinned);
    const totalVisible = entries.length;
    const selectedVisibleCount = entries.filter(entry => this.selectedChats.has(entry.id)).length;
    const selectedPinnedCount = pinnedEntries.filter(entry => this.selectedChats.has(entry.id)).length;
    const allUnpinnedSelected = unpinnedEntries.length > 0 && unpinnedEntries.every(entry => this.selectedChats.has(entry.id));

    if (selectAllCb) {
      if (totalVisible > 0 && selectedVisibleCount === totalVisible) {
        selectAllCb.checked = true;
        selectAllCb.indeterminate = false;
        selectAllCb.dataset.selectState = 'all';
      } else if (allUnpinnedSelected && pinnedEntries.length > 0 && selectedPinnedCount === 0) {
        selectAllCb.checked = false;
        selectAllCb.indeterminate = false;
        selectAllCb.dataset.selectState = 'unpinned';
      } else if (this.selectedChats.size > 0) {
        selectAllCb.checked = false;
        selectAllCb.indeterminate = true;
        selectAllCb.dataset.selectState = 'partial';
      } else {
        selectAllCb.checked = false;
        selectAllCb.indeterminate = false;
        selectAllCb.dataset.selectState = 'none';
      }
      selectAllCb.disabled = this.isDeleting;
    }

    if (statusText) {
      if (this.selectedChats.size > 0) {
        statusText.textContent = `(Đã chọn ${this.selectedChats.size})`;
        statusText.style.display = 'inline';
      } else {
        statusText.textContent = '';
        statusText.style.display = 'none';
      }
    }

    if (deleteBtn) {
      deleteBtn.disabled = this.selectedChats.size === 0 || this.isDeleting;
    }

    if (loadAllBtn) {
      loadAllBtn.disabled = this.isDeleting;
    }

    const checkboxes = document.querySelectorAll('.gemini-qol-checkbox-container input[type="checkbox"]');
    checkboxes.forEach(cb => {
      const parentContainer = cb.closest('.gemini-qol-checkbox-container');
      if (parentContainer) {
        const id = parentContainer.dataset.chatId;
        cb.checked = this.selectedChats.has(id);
        cb.disabled = this.isDeleting;
      }
    });
  }
};
