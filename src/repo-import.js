import { GeminiAutomator } from './automator.js';

/**
 * Manages bulk GitHub repository imports through Gemini's code import dialog.
 */
export const RepoImportController = {
  importQueue: [],
  isImportingMultiple: false,
  importTotalCount: 0,
  isReopeningDialog: false,

  parseUrls(text) {
    if (!text) return [];
    const regex = /https?:\/\/github\.com\/[^\s,;]+/g;
    const matches = text.match(regex) || [];
    return [...new Set(matches.map(url => url.replace(/[.,;]$/, '').trim()))];
  },

  getRepoNameFromUrl(url) {
    if (!url || typeof url !== 'string') return url || '';
    const parts = url.split('/');
    if (parts.length >= 5) {
      return `${parts.at(-2)}/${parts.at(-1)}`;
    }
    return url;
  },

  handleOverlayMutations(mutations) {
    let shouldReopenImport = false;
    for (const m of mutations) {
      for (const node of m.removedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE && node.querySelector?.('code-import-dialog')) {
          shouldReopenImport = true;
        }
      }
    }
    if (shouldReopenImport && this.isImportingMultiple && this.importQueue.length > 0 && !this.isReopeningDialog) {
      this.isReopeningDialog = true;
      this.scheduleReopenDialog();
    }
  },

  scanAndInjectImportDialog() {
    const dialog = document.querySelector('code-import-dialog');
    if (!dialog) return;

    const input = dialog.querySelector('[data-test-id="repo-url-input"]');
    if (!input || input.classList.contains('qol-monitored')) return;

    input.classList.add('qol-monitored');

    const container = dialog.querySelector('.repo-url-input-container');
    if (!container) return;

    let statusDiv = dialog.querySelector('.qol-import-status');
    if (!statusDiv) {
      statusDiv = document.createElement('div');
      statusDiv.className = 'qol-import-status';
      statusDiv.style.cssText = 'font-size: 12px; margin-top: 10px; font-family: "Google Sans", sans-serif; min-height: 20px; line-height: 1.5; font-weight: 500;';
      container.appendChild(statusDiv);
    }

    const nativeSubmitBtn = dialog.querySelector('[data-test-id="import-repository-button"]');
    if (!nativeSubmitBtn) return;

    let customSubmitBtn = dialog.querySelector('.qol-custom-import-btn');
    if (!customSubmitBtn) {
      customSubmitBtn = document.createElement('button');
      customSubmitBtn.className = nativeSubmitBtn.className + ' qol-custom-import-btn';
      customSubmitBtn.style.display = 'none';
      customSubmitBtn.innerHTML = `<span class="mat-mdc-button-persistent-ripple mdc-button__ripple"></span><span class="mdc-button__label">Nhập tất cả</span><span class="mat-focus-indicator"></span>`;
      nativeSubmitBtn.parentNode.insertBefore(customSubmitBtn, nativeSubmitBtn.nextSibling);

      customSubmitBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();

        const urls = this.parseUrls(input.value);
        if (urls.length > 1) {
          this.startMultipleImports(urls);
        }
      });
    }

    const checkValue = () => {
      if (this.isImportingMultiple) return;

      const urls = this.parseUrls(input.value);
      if (urls.length > 1) {
        nativeSubmitBtn.style.display = 'none';
        customSubmitBtn.style.display = 'inline-flex';
        statusDiv.textContent = `Phát hiện ${urls.length} kho lưu trữ. Extension sẽ tự động nhập lần lượt.`;
        statusDiv.style.color = '#5b96ee';
      } else {
        nativeSubmitBtn.style.display = 'inline-flex';
        customSubmitBtn.style.display = 'none';
        statusDiv.textContent = '';
      }
    };

    input.addEventListener('input', checkValue);
    input.addEventListener('change', checkValue);

    checkValue();

    if (this.isImportingMultiple && this.importQueue.length > 0) {
      this.processNextImport(dialog, input, nativeSubmitBtn, statusDiv);
    }
  },

  startMultipleImports(urls) {
    this.importQueue = urls;
    this.importTotalCount = urls.length;
    this.isImportingMultiple = true;

    const dialog = document.querySelector('code-import-dialog');
    const input = dialog ? dialog.querySelector('[data-test-id="repo-url-input"]') : null;
    const nativeSubmitBtn = dialog ? dialog.querySelector('[data-test-id="import-repository-button"]') : null;
    const statusDiv = dialog ? dialog.querySelector('.qol-import-status') : null;

    if (dialog && input && nativeSubmitBtn && statusDiv) {
      this.processNextImport(dialog, input, nativeSubmitBtn, statusDiv);
    }
  },

  async processNextImport(dialog, input, nativeSubmitBtn, statusDiv) {
    if (this.importQueue.length === 0) {
      this.isImportingMultiple = false;
      if (statusDiv) {
        statusDiv.textContent = 'Hoàn thành nhập tất cả kho lưu trữ!';
        statusDiv.style.color = '#4caf50';
      }
      return;
    }

    const currentUrl = this.importQueue.shift();
    const currentIndex = this.importTotalCount - this.importQueue.length;
    const baseStatus = `Đang nhập (${currentIndex}/${this.importTotalCount}): ${this.getRepoNameFromUrl(currentUrl)}`;

    if (statusDiv) {
      statusDiv.textContent = `${baseStatus} (Đang xác thực URL)...`;
      statusDiv.style.color = '#ff9800';
    }

    const customSubmitBtn = dialog.querySelector('.qol-custom-import-btn');
    if (customSubmitBtn) customSubmitBtn.style.display = 'none';

    input.focus();
    input.value = currentUrl;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.blur();

    await GeminiAutomator.waitForElement(() => {
      const currentDialog = document.querySelector('code-import-dialog');
      if (!currentDialog) return null;
      const btn = currentDialog.querySelector('[data-test-id="import-repository-button"]');
      return (btn && !btn.disabled && !btn.hasAttribute('disabled')) ? btn : null;
    }, 5000, dialog);

    if (statusDiv) {
      statusDiv.textContent = `${baseStatus} (Đang bấm nhập)...`;
    }

    for (let i = 0; i < 5; i++) {
      const activeDialog = document.querySelector('code-import-dialog');
      if (!activeDialog) break;

      const btn = activeDialog.querySelector('[data-test-id="import-repository-button"]');
      if (btn && !btn.disabled && !btn.hasAttribute('disabled')) {
        const clickEvent = new MouseEvent('click', {
          bubbles: true,
          cancelable: true,
          view: window
        });
        btn.dispatchEvent(clickEvent);

        try {
          btn.click();
        } catch (e) {
          /* ignore synthetic click error */
        }

        const form = activeDialog.querySelector('form');
        if (form) {
          form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        }
      }
      await GeminiAutomator.wait(500);
    }
  },

  async scheduleReopenDialog() {
    await GeminiAutomator.waitForElementToDisappear('code-import-dialog, .cdk-overlay-backdrop', 2000);

    if (!this.isImportingMultiple || this.importQueue.length === 0) {
      this.isReopeningDialog = false;
      return;
    }

    try {
      const toolsBtn = document.querySelector('gem-icon-button[arialabel*="tải lên" i], gem-icon-button[aria-label*="tải lên" i], gem-icon-button[arialabel*="công cụ" i], gem-icon-button[aria-label*="công cụ" i], gem-icon-button[arialabel*="Upload" i], gem-icon-button[aria-label*="Upload" i]');
      if (!toolsBtn) throw new Error('Tools button not found');
      toolsBtn.click();

      const findImportBtn = () => {
        const btn = document.querySelector('[data-test-id="import-hub-settings-button"], [routerlink="import"]');
        if (btn) return btn;

        const items = document.querySelectorAll('.mat-mdc-menu-item, [role="menuitem"]');
        for (const item of items) {
          const txt = item.textContent.toLowerCase();
          if (txt.includes('nhập bộ nhớ') || txt.includes('nhập mã') || txt.includes('import code') || txt.includes('import memory')) {
            return item;
          }
        }
        return null;
      };

      const findUploadSubmenuTrigger = () => {
        const triggers = document.querySelectorAll('.mat-mdc-menu-item-submenu-trigger, .mat-mdc-menu-trigger, [aria-haspopup="menu"]');
        for (const trigger of triggers) {
          const txt = trigger.textContent.toLowerCase();
          if (txt.includes('tải lên') || txt.includes('upload')) {
            return trigger;
          }
        }
        return null;
      };

      let importBtn = await GeminiAutomator.waitForElement(() => findImportBtn() || findUploadSubmenuTrigger(), 1000, document.body);

      if (importBtn && !findImportBtn()) {
        const uploadTrigger = findUploadSubmenuTrigger();
        if (uploadTrigger) {
          uploadTrigger.click();
          importBtn = await GeminiAutomator.waitForElement(() => findImportBtn(), 1000, document.body);
        }
      }

      if (!importBtn) {
        const triggers = document.querySelectorAll('.mat-mdc-menu-item-submenu-trigger, .mat-mdc-menu-trigger, [aria-haspopup="menu"], [data-test-id="more-tools-button"]');
        for (const trigger of triggers) {
          trigger.click();
          importBtn = await GeminiAutomator.waitForElement(() => findImportBtn(), 600, document.body);
          if (importBtn) {
            break;
          }
        }
      }

      if (!importBtn) throw new Error('Import button not found in menu after exploring submenus');
      importBtn.click();
    } catch (err) {
      console.error('Failed to reopen import dialog automatically:', err);
      this.isImportingMultiple = false;
      this.importQueue = [];
    } finally {
      this.isReopeningDialog = false;
    }
  }
};
