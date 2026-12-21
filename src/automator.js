import { Logger } from './logger.js';

/**
 * ============================================================================
 * 2. GEMINI AUTOMATION MODULE (Encapsulates DOM selectors & UI interactions)
 * ============================================================================
 */
export class GeminiAutomator {
  // DOM Selectors mapped in one place for maintainability (Updated for Gemini QoL)
  static SELECTORS = {
    SIDEBAR_LIST: 'conversations-list[data-test-id="all-conversations"], [data-test-id="all-conversations"], .conversations-list, recent-conversations-list, gem-conversations-list, [data-test-id="recent-conversations"], .recent-conversations-list',
    CHAT_ITEM: 'gem-nav-list-item[data-test-id="conversation"], [data-test-id="conversation"], gem-nav-list-item, conversation-item, .conversation-item, [role="listitem"]',
    CHAT_LINK: 'a[href*="/app/"]',
    CHAT_TITLE: '[data-test-id="conversation-title"], .title-text, [class*="title"]',
    ACTIONS_BTN: '[data-test-id="actions-menu-button"], button[aria-haspopup="menu"], mat-icon[fonticon="more_vert"], mat-icon[data-mat-icon-name="more_vert"], [data-mat-icon-name="more_vert"]',
    CONFIRM_BTN: '[data-test-id="confirm-button"] button, [data-test-id="confirm-button"], button[data-test-id="confirm-button"]',
    CANCEL_BTN: '[data-test-id="cancel-button"] button, [data-test-id="cancel-button"], button[data-test-id="cancel-button"]',
    MENU_ITEMS: '.mat-mdc-menu-item, button[role="menuitem"]',
    NATIVE_COPY_ICON: 'mat-icon[fonticon="copy"], mat-icon[data-mat-icon-name="copy"], mat-icon[fonticon="content_copy"], mat-icon[data-mat-icon-name="content_copy"]',
    TOOLBAR_CONTAINER: '.actions-container, [role="toolbar"], .response-actions-container, .message-actions, .response-actions',
    DEEP_RESEARCH_PANEL: 'deep-research-immersive-panel, immersive-panel, [class*="immersive-panel"], [class*="immersive"]',
    DEEP_RESEARCH_TOOLBAR: 'div.toolbar.has-title > div.action-buttons, .toolbar > .action-buttons',
    DEEP_RESEARCH_EXPORT_BTN: '[data-test-id="export-menu-button"], .export-menu-button',
    DEEP_RESEARCH_CONTENT: '.markdown.markdown-main-panel, message-content, .markdown',
    DEEP_RESEARCH_CREATE_BTN: 'canvas-create-button, [data-test-id="create-button"]',
    DEEP_RESEARCH_STREAMING: '[aria-busy="true"], .streaming, mat-progress-spinner'
  };

  /**
   * Dispatches clean click event to interactive targets.
   * @param {HTMLElement} el 
   */
  static triggerClick(el) {
    if (!el) return;

    const innerNative = el.querySelector?.('button, [role="button"], a, input');
    const targetEl = innerNative || el.closest?.('button, [role="button"], a, input, [role="menuitem"], gem-button, .mat-mdc-menu-item') || el;
    if (!targetEl || targetEl.disabled || targetEl.getAttribute?.('aria-disabled') === 'true') return;

    try {
      if (typeof targetEl.focus === 'function') targetEl.focus();
    } catch (e) {}

    try {
      targetEl.click();
    } catch (e) {}
  }

  /**
   * Generic Internal DOM Condition Waiter (DRY helper to eliminate code duplication)
   */
  static _waitForCondition(conditionFn, timeoutMs = 1500, targetContainer = null) {
    return new Promise((resolve) => {
      const container = targetContainer || document.body;
      const initial = conditionFn(container);
      if (initial !== null && initial !== false) return resolve(initial);

      let observer = null;
      let timer = null;

      const cleanup = () => {
        if (observer) { observer.disconnect(); observer = null; }
        if (timer) { clearTimeout(timer); timer = null; }
      };

      observer = new MutationObserver(() => {
        const res = conditionFn(container);
        if (res !== null && res !== false) {
          cleanup();
          resolve(res);
        }
      });

      try {
        observer.observe(container, { childList: true, subtree: true });
      } catch (e) {
        observer.observe(document.body, { childList: true, subtree: true });
      }

      timer = setTimeout(() => {
        cleanup();
        resolve(conditionFn(container));
      }, timeoutMs);
    });
  }

  /**
   * Immediate-Evaluating Flexible Promise Waiter for DOM Elements
   */
  static waitForElement(matcherOrSelector, timeoutMs = 1500, targetContainer = null) {
    const resolveMatcher = (container) => {
      if (typeof matcherOrSelector === 'function') {
        try { return matcherOrSelector(container); } catch (e) { return null; }
      }
      if (typeof matcherOrSelector === 'string') {
        return container.querySelector(matcherOrSelector) || document.querySelector(matcherOrSelector);
      }
      return null;
    };
    return GeminiAutomator._waitForCondition(resolveMatcher, timeoutMs, targetContainer);
  }

  /**
   * Immediate-Evaluating Flexible Promise Waiter for DOM Element Removal
   */
  static waitForElementToDisappear(matcherOrSelector, timeoutMs = 1500, targetContainer = null) {
    const resolveMatcher = (container) => {
      if (typeof matcherOrSelector === 'function') {
        try { return matcherOrSelector(container) ? null : true; } catch (e) { return true; }
      }
      if (typeof matcherOrSelector === 'string') {
        const found = container.querySelector(matcherOrSelector) || document.querySelector(matcherOrSelector);
        return found ? null : true;
      }
      return true;
    };
    return GeminiAutomator._waitForCondition(resolveMatcher, timeoutMs, targetContainer);
  }

  /**
   * Unified Async Overlay & Scroll-Lock Cleanup Helper
   */
  static async cleanupOverlaysAndScrollLocks() {
    const hasActiveDialog = document.querySelector('mat-dialog-container, code-import-dialog, [role="dialog"]');
    if (!hasActiveDialog) {
      const body = document.body;
      const html = document.documentElement;
      if (body) {
        body.classList.remove('cdk-global-scrollblock');
        body.style.top = ''; body.style.position = ''; body.style.paddingRight = ''; body.style.overflow = '';
      }
      if (html) {
        html.classList.remove('cdk-global-scrollblock');
        html.style.top = ''; html.style.position = ''; html.style.paddingRight = ''; html.style.overflow = '';
      }

      const orphanedBackdrop = document.querySelector('.cdk-overlay-container > .cdk-overlay-backdrop');
      const overlayPanes = document.querySelectorAll('.cdk-overlay-container > .cdk-overlay-pane:not(:empty)');
      if (orphanedBackdrop && overlayPanes.length === 0) {
        try { orphanedBackdrop.remove(); } catch (e) {}
      }
    }
  }

  /**
   * Finds the native copy button inside a response element with multiple fallbacks.
   * @param {HTMLElement} responseEl 
   * @returns {HTMLElement|null}
   */
  static findNativeCopyButton(responseEl) {
    // 1. Try finding by icon first
    const copyIcon = responseEl.querySelector(GeminiAutomator.SELECTORS.NATIVE_COPY_ICON);
    if (copyIcon) {
      const btn = copyIcon.closest('button');
      if (btn) return btn;
    }
    // 2. Fallback: check all buttons for aria-label or title (English & Vietnamese)
    const buttons = responseEl.querySelectorAll('button');
    for (const btn of buttons) {
      const label = (btn.getAttribute('aria-label') || btn.getAttribute('title') || '').toLowerCase();
      if (label.includes('copy') || label.includes('chép') || label.includes('sao')) {
        return btn;
      }
    }
    return null;
  }

  /**
   * Helper promise to sleep.
   * @param {number} ms - Milliseconds to sleep
   */
  static wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Find a sidebar conversation list item node by its unique Chat ID.
   * @param {string} chatId - The conversation ID
   * @returns {HTMLElement|null} The matching element
   */
  static findSidebarItem(chatId) {
    const items = document.querySelectorAll(GeminiAutomator.SELECTORS.CHAT_ITEM);
    for (const item of items) {
      if (item.dataset.qolDeleted === 'true' || item.style.display === 'none') continue;
      const a = item.querySelector(GeminiAutomator.SELECTORS.CHAT_LINK);
      if (a) {
        const href = a.getAttribute('href');
        if (href?.includes(chatId)) {
          return item;
        }
      }
    }
    return null;
  }

  /**
   * Resolves the active sidebar conversation list container across legacy and current Gemini DOMs.
   * @returns {HTMLElement|null} The conversation list container element
   */
  static getSidebarList() {
    const legacyList = document.querySelector(GeminiAutomator.SELECTORS.SIDEBAR_LIST);
    if (legacyList) return legacyList;

    const firstItem = document.querySelector(GeminiAutomator.SELECTORS.CHAT_ITEM);
    return firstItem?.parentElement || null;
  }

  /**
   * Determines whether a sidebar conversation row is pinned.
   * Checks icon elements directly so chat titles containing "push_pin" do not false-positive.
   * @param {HTMLElement} item - The conversation row element
   * @returns {boolean} True if pinned
   */
  static isConversationPinned(item) {
    if (!item) return false;

    if (item.querySelector('mat-icon[fonticon="push_pin"], mat-icon[data-mat-icon-name="push_pin"], [data-mat-icon-name="push_pin"], [fonticonname="push_pin"]')) {
      return true;
    }

    const icons = item.querySelectorAll('span[aria-hidden="true"]');
    for (const icon of icons) {
      if (icon.textContent.trim() === 'push_pin') {
        return true;
      }
    }
    return false;
  }

  /**
   * Extracts the chat ID from a sidebar conversation row link.
   * @param {HTMLElement} item - The conversation row element
   * @returns {string|null} The chat ID or null
   */
  static getChatIdFromItem(item) {
    const a = item?.querySelector(GeminiAutomator.SELECTORS.CHAT_LINK);
    const href = a?.getAttribute('href');
    const match = href?.match(/\/app\/([a-z0-9]+)/i);
    return match ? match[1] : null;
  }

  /**
   * Extracts the display title from a sidebar conversation row.
   * @param {HTMLElement} item - The conversation row element
   * @returns {string} The conversation title
   */
  static getChatTitleFromItem(item) {
    const titleSpan = item?.querySelector(GeminiAutomator.SELECTORS.CHAT_TITLE);
    return titleSpan ? titleSpan.textContent.trim() : 'Cuộc trò chuyện';
  }

  /**
   * Scans parents from the list element to locate the scrollable viewport container.
   * @returns {HTMLElement|null} The scrollable parent container
   */
  static getScrollContainer() {
    const list = GeminiAutomator.getSidebarList();
    if (!list) return null;
    
    let parent = list.parentElement;
    while (parent && parent !== document.body) {
      const style = window.getComputedStyle(parent);
      if (style.overflowY === 'auto' || style.overflowY === 'scroll' || parent.classList.contains('content-wrapper')) {
        return parent;
      }
      parent = parent.parentElement;
    }
    return list.parentElement;
  }

  /**
   * Scrolls the conversation list to trigger AJAX fetches.
   */
  static scrollSidebarToBottom() {
    const list = GeminiAutomator.getSidebarList();
    if (!list) return;

    // 1. Try scrolling last conversation element into view (Intersection Observer trigger)
    const items = list.querySelectorAll(GeminiAutomator.SELECTORS.CHAT_ITEM);
    if (items.length > 0) {
      try {
        items[items.length - 1].scrollIntoView({ block: 'end' });
      } catch (err) {
        console.warn('ScrollIntoView fallback failed:', err);
      }
    }

    // 2. Scroll the container viewport and dispatch scroll event
    const container = GeminiAutomator.getScrollContainer();
    if (container) {
      container.scrollTop = container.scrollHeight;
      container.dispatchEvent(new Event('scroll'));
    }
  }

  /**
   * Scrolls all scrollable parents of the conversation list to the very top.
   */
  static scrollSidebarToTop() {
    const list = GeminiAutomator.getSidebarList();
    if (!list) return;

    let parent = list.parentElement;
    while (parent && parent !== document.body) {
      if (parent.scrollTop > 0 || parent.scrollHeight > parent.clientHeight) {
        parent.scrollTop = 0;
        parent.dispatchEvent(new Event('scroll'));
      }
      parent = parent.parentElement;
    }
  }

  /**
   * Loops scrolling down the sidebar to load all available conversations.
   * @param {Function} onScrollStepCallback - Invoked on each scroll cycle
   */
  static async loadAllChats(onScrollStepCallback) {
    const list = GeminiAutomator.getSidebarList();
    const container = GeminiAutomator.getScrollContainer();
    if (!list || !container) return;

    let lastCount = 0;
    let noChangeAttempts = 0;
    let totalSteps = 0;
    const maxTotalSteps = 100;

    while (noChangeAttempts < 3 && totalSteps < maxTotalSteps) {
      totalSteps++;
      const currentItems = document.querySelectorAll(GeminiAutomator.SELECTORS.CHAT_ITEM);
      const currentCount = currentItems.length;

      if (currentCount === lastCount) {
        noChangeAttempts++;
      } else {
        noChangeAttempts = 0;
        lastCount = currentCount;
      }

      GeminiAutomator.scrollSidebarToBottom();
      if (onScrollStepCallback) onScrollStepCallback(currentCount);

      await GeminiAutomator.waitForElement(() => {
        const nowCount = document.querySelectorAll(GeminiAutomator.SELECTORS.CHAT_ITEM).length;
        return nowCount > currentCount ? document.body : null;
      }, 1500, list);

      const isAtBottom = (container.scrollHeight - container.scrollTop - container.clientHeight) <= 25;
      if (noChangeAttempts >= 3 && isAtBottom) {
        break;
      }
    }
  }

  /**
   * Query the DOM for the dynamic Delete option button in open menus.
   * @returns {HTMLElement|null} The delete menu item element
   */
  static findDeleteMenuButton() {
    const exact = document.querySelector(
      '.cdk-overlay-pane [data-test-id="delete-button"], ' +
      '.mat-mdc-menu-panel [data-test-id="delete-button"], ' +
      '[role="menu"] [data-test-id="delete-button"], ' +
      '[data-test-id="delete-button"]'
    );
    if (exact) {
      return exact.closest('[role="menuitem"], .mat-mdc-menu-item, button, gmp-menu-item, gem-menu-item') || exact;
    }

    const icon = document.querySelector(
      '.cdk-overlay-pane mat-icon[fonticon="delete"], ' +
      '.cdk-overlay-pane gem-icon[fonticonname="delete"], ' +
      '.cdk-overlay-pane [data-mat-icon-name="delete"]'
    );
    if (icon) {
      return icon.closest('[role="menuitem"], .mat-mdc-menu-item, button, gmp-menu-item, gem-menu-item') || icon;
    }

    return null;
  }

  /**
   * Query the DOM for the dynamic Delete confirmation button in popup modal.
   * Target the second action button (Confirm) in the active dialog without language scan.
   * @returns {HTMLElement|null} The confirm button element
   */
  static findConfirmButton() {
    const dialogs = document.querySelectorAll('message-dialog, mat-dialog-container, [role="dialog"]');
    if (dialogs.length > 0) {
      for (let i = dialogs.length - 1; i >= 0; i--) {
        const dialog = dialogs[i];
        const confirmBtn = dialog.querySelector('mat-dialog-actions gem-button:nth-of-type(2) button, mat-dialog-actions gem-button:nth-of-type(2), gem-button:nth-of-type(2) button');
        if (confirmBtn) {
          return confirmBtn.querySelector?.('button') || confirmBtn;
        }
      }
    }

    const testIdBtn = document.querySelector(GeminiAutomator.SELECTORS.CONFIRM_BTN);
    if (testIdBtn) {
      return testIdBtn.querySelector?.('button') || testIdBtn.closest('button') || testIdBtn;
    }

    return null;
  }

  /**
   * Waits for active dialog overlay to unmount or close.
   */
  static async waitForDialogClose(maxWait = 1500) {
    await this.waitForElementToDisappear('mat-dialog-container, .mat-mdc-dialog-container, [role="dialog"]', maxWait);
    await this.cleanupOverlaysAndScrollLocks();
  }

  /**
   * Automation pipeline to delete a conversation cleanly and rapidly.
   * @param {string} chatId - ID of the conversation
   * @returns {Promise<number>} Elapsed time in ms
   */
  static async deleteConversation(chatId) {
    Logger.log('Automator', `Starting deletion for chatId: ${chatId}`);
    const safeChatId = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(chatId) : chatId;
    const item = this.findSidebarItem(safeChatId) || this.findSidebarItem(chatId);
    if (!item) {
      Logger.error('Automator', `Item not found for ID: ${chatId}`);
      throw new Error(`Item not found for ID: ${chatId}`);
    }

    const startTime = Date.now();

    // Optimistic UI feedback
    item.classList.add('qol-deleting');
    item.dataset.qolStatus = 'deleting';
    item.style.pointerEvents = 'none';
    item.style.opacity = '0.5';

    try {
      // 1. Hover/Focus and trigger Actions Menu
      try {
        item.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
      } catch (e) {}

      let actionsBtn = item.querySelector(GeminiAutomator.SELECTORS.ACTIONS_BTN);
      if (!actionsBtn) {
        const moreVertIcon = item.querySelector('mat-icon[fonticon="more_vert"], mat-icon[data-mat-icon-name="more_vert"], [data-mat-icon-name="more_vert"]');
        if (moreVertIcon) {
          actionsBtn = moreVertIcon.closest('button, gem-icon-button, [aria-haspopup="menu"]') || moreVertIcon;
        }
      }
      if (!actionsBtn) {
        throw new Error('Actions menu button not found');
      }
      this.triggerClick(actionsBtn);

      // 2. Click Delete button in menu (fast wait ~800ms timeout)
      const overlayContainer = document.querySelector('.cdk-overlay-container') || document.body;
      const deleteBtn = await this.waitForElement(() => GeminiAutomator.findDeleteMenuButton(), 800, overlayContainer);
      if (!deleteBtn) {
        throw new Error('Timeout waiting for Delete menu option');
      }
      this.triggerClick(deleteBtn);

      // 3. Confirm in popup dialog (fast wait ~800ms timeout)
      const confirmBtn = await this.waitForElement(() => GeminiAutomator.findConfirmButton(), 800, overlayContainer);
      if (!confirmBtn) {
        throw new Error('Timeout waiting for Confirm button in modal dialog');
      }
      this.triggerClick(confirmBtn);

      // 4. Settle brief cooldown (100ms) without blocking on 3.5s backdrop unmount
      await this.wait(100);

      // Success State
      item.style.display = 'none';
      item.classList.remove('qol-deleting');
      item.dataset.qolStatus = 'deleted';
      item.dataset.qolDeleted = 'true';
    } catch (err) {
      Logger.error('Automator', `Deletion failed for ${chatId}: ${err.message}`);
      // Failure Revert in catch block
      item.classList.remove('qol-deleting');
      item.dataset.qolStatus = 'injected';
      item.style.pointerEvents = '';
      item.style.opacity = '';
      item.style.display = '';
      this.dismissDialog();
      throw err;
    }

    const elapsed = Date.now() - startTime;
    Logger.log('Automator', `Successfully deleted chatId: ${chatId} in ${elapsed}ms`);
    return elapsed;
  }

  /**
   * Triggers a cancel event on open dialogs as a recovery step.
   */
  static dismissDialog() {
    const cancelBtn = document.querySelector(GeminiAutomator.SELECTORS.CANCEL_BTN);
    if (cancelBtn) {
      try { cancelBtn.click(); } catch (e) {}
      return;
    }
    const dialogs = document.querySelectorAll('message-dialog, mat-dialog-container, [role="dialog"]');
    if (dialogs.length > 0) {
      const activeDialog = dialogs[dialogs.length - 1];
      const cancel = activeDialog.querySelector('mat-dialog-actions gem-button:nth-of-type(1), mat-dialog-actions button');
      if (cancel) {
        try { (cancel.querySelector?.('button') || cancel).click(); } catch (e) {}
      }
    }
  }
}

