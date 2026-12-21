import { GeminiAutomator } from './automator.js';
import { QuotaMonitor } from './quota.js';
import { Logger } from './logger.js';
import { SidebarController } from './sidebar.js';
import { CopyMarkdownController } from './copy-markdown.js';
import { RepoImportController } from './repo-import.js';

/**
 * Thin root coordinator wiring lifecycle observers, SPA navigation hooks,
 * quota iframe sync, and feature controllers.
 */
export const ContentCoordinator = {
  quotaData: null,
  sidebarObserver: null,
  responseObserver: null,
  overlayObserver: null,
  shellObserver: null,
  scanTimeout: null,

  refreshQuota() {
    if (window.self !== window.top) return;

    let iframe = document.getElementById('qol-quota-iframe');
    if (!iframe) {
      iframe = document.createElement('iframe');
      iframe.id = 'qol-quota-iframe';
      iframe.style.display = 'none';
      iframe.src = QuotaMonitor.getUsageUrl();
      document.body.appendChild(iframe);
    } else {
      try {
        iframe.contentWindow.location.reload();
      } catch (err) {
        iframe.src = QuotaMonitor.getUsageUrl();
      }
    }
  },

  initIframeQuotaListener() {
    const checkAndSend = () => {
      const currentlyDiv = document.querySelector('[data-test-id="gxu-currently"]');
      const weeklyDiv = document.querySelector('[data-test-id="gxu-weekly"]');
      if (currentlyDiv || weeklyDiv) {
        let dailyUsage = '0%';
        let dailyReset = '';
        if (currentlyDiv) {
          const pElements = currentlyDiv.querySelectorAll('*');
          pElements.forEach(p => {
            const txt = p.textContent.trim();
            if (txt.includes('%')) {
              dailyUsage = txt.replace(/Đã sử dụng\s+/i, '').replace(/Used\s+/i, '');
            } else if (p.classList.contains('reset-time-luminous') || txt.toLowerCase().includes('đặt lại') || txt.toLowerCase().includes('reset')) {
              dailyReset = txt;
            }
          });
        }

        let weeklyUsage = '0%';
        let weeklyReset = '';
        if (weeklyDiv) {
          const pElements = weeklyDiv.querySelectorAll('*');
          pElements.forEach(p => {
            const txt = p.textContent.trim();
            if (txt.includes('%')) {
              weeklyUsage = txt.replace(/Đã sử dụng\s+/i, '').replace(/Used\s+/i, '');
            } else if (p.classList.contains('reset-time-luminous') || txt.toLowerCase().includes('đặt lại') || txt.toLowerCase().includes('reset')) {
              weeklyReset = txt;
            }
          });
        }

        window.parent.postMessage({
          type: 'GEMINI_QOL_QUOTA_UPDATE',
          data: { dailyUsage, dailyReset, weeklyUsage, weeklyReset }
        }, window.location.origin);
      }
    };

    checkAndSend();
    const observer = new MutationObserver(() => checkAndSend());
    observer.observe(document.body, { childList: true, subtree: true });
  },

  setupObservers() {
    // 1. Shallow document.body shell observer (subtree: false) to catch layout container mounts
    if (!this.shellObserver) {
      this.shellObserver = new MutationObserver((mutations) => {
        for (const m of mutations) {
          for (const node of m.addedNodes) {
            if (node.nodeType === Node.ELEMENT_NODE) {
              const tagName = (node.tagName || '').toLowerCase();
              if (tagName.includes('sidenav') || node.classList.contains('cdk-overlay-container')) {
                this.scheduleScan();
              }
            }
          }
        }
      });
      try {
        this.shellObserver.observe(document.body, { childList: true, subtree: false });
      } catch (e) {}
    }

    // 2. Sidebar Observer
    const sidebarContainer = document.querySelector('mat-sidenav-container') || GeminiAutomator.getSidebarList();
    if (sidebarContainer && !this.sidebarObserver) {
      this.sidebarObserver = new MutationObserver(() => this.scheduleScan());
      try {
        this.sidebarObserver.observe(sidebarContainer, { childList: true, subtree: true });
      } catch (e) {}
    }

    // 3. Main Response Viewport Observer
    const responseContainer = document.querySelector('main, [role="main"]') || document.body;
    if (responseContainer && !this.responseObserver) {
      this.responseObserver = new MutationObserver(() => this.scheduleScan());
      try {
        this.responseObserver.observe(responseContainer, { childList: true, subtree: true });
      } catch (e) {}
    }

    // 4. CDK Overlay Container Observer
    const overlayContainer = document.querySelector('.cdk-overlay-container');
    if (overlayContainer && !this.overlayObserver) {
      this.overlayObserver = new MutationObserver((mutations) => {
        RepoImportController.handleOverlayMutations(mutations);
        this.scheduleScan();
      });
      try {
        this.overlayObserver.observe(overlayContainer, { childList: true, subtree: true });
      } catch (e) {}
    }
  },

  scheduleScan() {
    if (this.scanTimeout) {
      clearTimeout(this.scanTimeout);
    }
    this.scanTimeout = setTimeout(() => {
      this.scanAndInject();
    }, 100);
  },

  scanAndInject() {
    this.setupObservers();
    SidebarController.injectSidebarToolbar({ onAfterDelete: () => this.refreshQuota() });

    const items = document.querySelectorAll(GeminiAutomator.SELECTORS.CHAT_ITEM);
    items.forEach(item => SidebarController.injectCheckbox(item));

    const responses = document.querySelectorAll('model-response');
    responses.forEach(res => CopyMarkdownController.injectMarkdownCopyButton(res));

    CopyMarkdownController.injectDeepResearchToolbarButton();
    CopyMarkdownController.injectDeepResearchExportMenuItem();

    if (this.quotaData) {
      QuotaMonitor.updateSidebarQuotaUI(this.quotaData);
    }

    RepoImportController.scanAndInjectImportDialog();
  },

  init() {
    const isIframe = window.self !== window.top;
    if (isIframe) {
      if (window.location.pathname.includes('/usage')) {
        this.initIframeQuotaListener();
      }
      return;
    }

    Logger.log('Coordinator', 'Gemini QoL Content Extension initialized');
    this.scanAndInject();
    this.refreshQuota();

    window.addEventListener('message', (e) => {
      if (e.origin !== window.location.origin) return;
      if (e.data?.type === 'GEMINI_QOL_QUOTA_UPDATE') {
        this.quotaData = e.data.data;
        QuotaMonitor.updateSidebarQuotaUI(this.quotaData);
      }
    });

    window.addEventListener('beforeunload', (e) => {
      if (SidebarController.isDeleting) {
        e.preventDefault();
      }
    });

    setInterval(() => this.refreshQuota(), 120000);
    window.addEventListener('focus', () => this.refreshQuota());

    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-test-id="send-button"], .send-button');
      if (btn) {
        setTimeout(() => this.refreshQuota(), 5000);
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        const textarea = e.target.closest('textarea, [contenteditable]');
        if (textarea) {
          setTimeout(() => this.refreshQuota(), 5000);
        }
      }
    });

    window.addEventListener('popstate', () => this.scheduleScan());

    const originalPushState = history.pushState;
    history.pushState = function(...args) {
      originalPushState.apply(this, args);
      ContentCoordinator.scheduleScan();
    };
    const originalReplaceState = history.replaceState;
    history.replaceState = function(...args) {
      originalReplaceState.apply(this, args);
      ContentCoordinator.scheduleScan();
    };

    this.setupObservers();
  }
};

// Auto initialize on DOM ready
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => ContentCoordinator.init());
  } else {
    ContentCoordinator.init();
  }
}
