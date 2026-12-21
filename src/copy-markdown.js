import { i18n } from './i18n.js';
import { MarkdownConverter } from './markdown.js';
import { GeminiAutomator } from './automator.js';
import { Logger } from './logger.js';

/**
 * Manages Copy-as-Markdown buttons for chat responses, Deep Research toolbars,
 * and Share & export dropdown menus.
 */
export const CopyMarkdownController = {
  async executeCopyMarkdown(contentEl, btnEl, { clipboardWriter = null, isMenuItem = false } = {}) {
    if (!contentEl) {
      Logger.error('CopyMarkdown', 'Cannot copy markdown: content element is null');
      return false;
    }

    const isStreaming = !!contentEl.closest?.(GeminiAutomator.SELECTORS.DEEP_RESEARCH_STREAMING) ||
                        !!contentEl.querySelector?.(GeminiAutomator.SELECTORS.DEEP_RESEARCH_STREAMING) ||
                        contentEl.getAttribute?.('aria-busy') === 'true' ||
                        contentEl.classList?.contains('streaming');

    if (isStreaming) {
      Logger.log('CopyMarkdown', 'Report is currently generating/streaming');
      if (btnEl) {
        const tooltip = btnEl.querySelector?.('.qol-tooltip');
        if (tooltip) {
          const orig = tooltip.textContent;
          tooltip.textContent = i18n.t('reportGenerating');
          setTimeout(() => { tooltip.textContent = orig; }, 2000);
        }
      }
      return false;
    }

    const rawMd = MarkdownConverter.fromHtml(contentEl);
    const cleanMd = MarkdownConverter.cleanMarkdown(rawMd);

    try {
      const writeFn = clipboardWriter || ((text) => navigator.clipboard.writeText(text));
      await writeFn(cleanMd);

      if (btnEl) {
        if (btnEl._qolResetTimer) {
          clearTimeout(btnEl._qolResetTimer);
        }

        if (!btnEl._qolOriginalHtml) {
          btnEl._qolOriginalHtml = btnEl.innerHTML;
        }

        if (isMenuItem) {
          btnEl.classList.add('copied');
        } else {
          btnEl.innerHTML = `
            <span class="mat-mdc-button-persistent-ripple mdc-icon-button__ripple"></span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#4caf50" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="vertical-align: middle;">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            <span class="qol-tooltip">${i18n.t('copied')}</span>
            <span class="mat-focus-indicator"></span>
          `;
          btnEl.classList.add('copied');
        }

        btnEl._qolResetTimer = setTimeout(() => {
          if (btnEl._qolOriginalHtml) {
            btnEl.innerHTML = btnEl._qolOriginalHtml;
          }
          btnEl.classList.remove('copied');
          btnEl._qolResetTimer = null;
        }, 2000);
      }

      return true;
    } catch (err) {
      Logger.error('CopyMarkdown', 'Failed to copy Markdown content: ' + (err.message || err));
      return false;
    }
  },

  injectMarkdownCopyButton(responseEl) {
    const status = responseEl.dataset.qolStatus;
    if (status === 'injected' || status === 'no-copy' || responseEl.querySelector('.qol-copy-markdown-btn')) {
      if (responseEl.querySelector('.qol-copy-markdown-btn')) {
        responseEl.dataset.qolStatus = 'injected';
      }
      return;
    }

    const nativeCopyBtn = GeminiAutomator.findNativeCopyButton(responseEl);
    if (!nativeCopyBtn) {
      const isStreaming = !!responseEl.querySelector('.streaming') || responseEl.getAttribute('aria-busy') === 'true';
      if (!isStreaming) {
        responseEl.dataset.qolStatus = 'no-copy';
      }
      return;
    }

    const mainToolbar = nativeCopyBtn.closest(GeminiAutomator.SELECTORS.TOOLBAR_CONTAINER) || nativeCopyBtn.parentElement?.parentElement;
    if (!mainToolbar) return;

    const btn = document.createElement('button');
    btn.className = nativeCopyBtn.className + ' qol-copy-markdown-btn';
    btn.title = i18n.t('copyMd');
    btn.setAttribute('type', 'button');
    btn.setAttribute('aria-label', i18n.t('copyMd'));
    btn.setAttribute('tabindex', '0');
    btn.innerHTML = `
      <span class="mat-mdc-button-persistent-ripple mdc-icon-button__ripple"></span>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align: middle;">
        <path d="M7 16V8l3 4 3-4v8"/>
        <path d="M16 8h2a2.5 2.5 0 0 1 2.5 2.5v3a2.5 2.5 0 0 1-2.5 2.5h-2V8z"/>
      </svg>
      <span class="qol-tooltip">${i18n.t('copyTooltip')}</span>
      <span class="mat-focus-indicator"></span>
    `;

    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      e.preventDefault();

      const contentEl = responseEl.querySelector('message-content') ||
                        responseEl.querySelector('.message-content') ||
                        responseEl;

      await this.executeCopyMarkdown(contentEl, btn);
    });

    let currentChild = nativeCopyBtn;
    while (currentChild.parentElement && currentChild.parentElement !== mainToolbar) {
      currentChild = currentChild.parentElement;
    }

    mainToolbar.insertBefore(btn, currentChild.nextSibling);
    responseEl.dataset.qolStatus = 'injected';
  },

  injectDeepResearchToolbarButton() {
    const toolbars = document.querySelectorAll(GeminiAutomator.SELECTORS.DEEP_RESEARCH_TOOLBAR);
    if (!toolbars || toolbars.length === 0) return;

    toolbars.forEach(toolbar => {
      if (toolbar.querySelector('.qol-copy-report-md-btn')) return;

      const btn = document.createElement('button');
      btn.className = 'qol-copy-markdown-btn qol-copy-report-md-btn';
      btn.setAttribute('type', 'button');
      btn.setAttribute('aria-label', i18n.t('copyReportMd'));
      btn.setAttribute('title', i18n.t('copyReportMd'));
      btn.setAttribute('tabindex', '0');
      btn.innerHTML = `
        <span class="mat-mdc-button-persistent-ripple mdc-icon-button__ripple"></span>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align: middle;">
          <path d="M7 16V8l3 4 3-4v8"/>
          <path d="M16 8h2a2.5 2.5 0 0 1 2.5 2.5v3a2.5 2.5 0 0 1-2.5 2.5h-2V8z"/>
        </svg>
        <span class="qol-tooltip">${i18n.t('copyReportMd')}</span>
        <span class="mat-focus-indicator"></span>
      `;

      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        e.preventDefault();

        const panel = toolbar.closest(GeminiAutomator.SELECTORS.DEEP_RESEARCH_PANEL) ||
                      toolbar.closest('chat-window, .main-content') ||
                      document.querySelector(GeminiAutomator.SELECTORS.DEEP_RESEARCH_PANEL);

        const contentEl = panel?.querySelector(GeminiAutomator.SELECTORS.DEEP_RESEARCH_CONTENT) ||
                          document.querySelector(`${GeminiAutomator.SELECTORS.DEEP_RESEARCH_PANEL} ${GeminiAutomator.SELECTORS.DEEP_RESEARCH_CONTENT}`) ||
                          document.querySelector(GeminiAutomator.SELECTORS.DEEP_RESEARCH_CONTENT);

        await this.executeCopyMarkdown(contentEl, btn);
      });

      const refBtn = toolbar.querySelector(GeminiAutomator.SELECTORS.DEEP_RESEARCH_CREATE_BTN) ||
                     toolbar.querySelector(GeminiAutomator.SELECTORS.DEEP_RESEARCH_EXPORT_BTN) ||
                     toolbar.firstElementChild;

      if (refBtn) {
        toolbar.insertBefore(btn, refBtn);
      } else {
        toolbar.appendChild(btn);
      }
    });
  },

  injectDeepResearchExportMenuItem() {
    const menus = document.querySelectorAll('.cdk-overlay-pane gem-menu, .cdk-overlay-pane [role="menu"]');
    if (!menus || menus.length === 0) return;

    menus.forEach(menu => {
      if (menu.querySelector('.qol-export-md-menu-item')) return;

      const nativeCopyItem = menu.querySelector('[data-test-id="copy-button"]') ||
                             menu.querySelector('[data-test-id="export-to-docs-button"]') ||
                             menu.querySelector('[data-test-id="share-button"]');

      if (!nativeCopyItem) return;

      const menuItem = document.createElement('button');
      menuItem.className = 'qol-export-md-menu-item';
      menuItem.setAttribute('type', 'button');
      menuItem.setAttribute('role', 'menuitem');
      menuItem.setAttribute('tabindex', '0');
      menuItem.setAttribute('aria-label', i18n.t('copyMdMenu'));
      menuItem.innerHTML = `
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M7 16V8l3 4 3-4v8"/>
          <path d="M16 8h2a2.5 2.5 0 0 1 2.5 2.5v3a2.5 2.5 0 0 1-2.5 2.5h-2V8z"/>
        </svg>
        <span class="menu-item-label">${i18n.t('copyMdMenu')}</span>
      `;

      const handleAction = async (e) => {
        e.stopPropagation();
        e.preventDefault();

        const panel = document.querySelector(GeminiAutomator.SELECTORS.DEEP_RESEARCH_PANEL) ||
                      document.querySelector('.toolbar.has-title')?.closest('chat-window, .main-content') ||
                      document;

        const contentEl = panel?.querySelector(GeminiAutomator.SELECTORS.DEEP_RESEARCH_CONTENT) ||
                          document.querySelector(`${GeminiAutomator.SELECTORS.DEEP_RESEARCH_PANEL} ${GeminiAutomator.SELECTORS.DEEP_RESEARCH_CONTENT}`) ||
                          document.querySelector(GeminiAutomator.SELECTORS.DEEP_RESEARCH_CONTENT);

        await this.executeCopyMarkdown(contentEl, menuItem, { isMenuItem: true });

        const backdrop = document.querySelector('.cdk-overlay-backdrop');
        if (backdrop) {
          backdrop.click();
        }
      };

      menuItem.addEventListener('click', handleAction);
      menuItem.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          handleAction(e);
        }
      });

      if (nativeCopyItem.nextSibling) {
        nativeCopyItem.parentNode.insertBefore(menuItem, nativeCopyItem.nextSibling);
      } else {
        nativeCopyItem.parentNode.appendChild(menuItem);
      }
    });
  }
};
