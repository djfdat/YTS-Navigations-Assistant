/**
 * Zero-UI content script for Left/Right arrow pagination on YTS browse pages.
 */
(function initializeYtsNavigationAssistant() {
  'use strict';

  const INITIALIZATION_FLAG = '__ytsNavigationAssistantInitialized';
  const NAVIGATION_LOCK_RESET_MS = 1500;
  const pagination = globalThis.YTSNavPagination;

  if (!pagination || !pagination.isEligiblePath(window.location.pathname)) return;
  if (globalThis[INITIALIZATION_FLAG]) return;
  globalThis[INITIALIZATION_FLAG] = true;

  let isNavigating = false;
  let resetLockTimer = null;

  function scheduleLockReset() {
    window.clearTimeout(resetLockTimer);
    resetLockTimer = window.setTimeout(() => {
      isNavigating = false;
    }, NAVIGATION_LOCK_RESET_MS);
  }

  function navigateTo(link) {
    if (!link || isNavigating) return;

    isNavigating = true;
    scheduleLockReset();

    try {
      link.click();
    } catch {
      if (link.href) {
        window.location.assign(link.href);
        return;
      }
      isNavigating = false;
    }
  }

  function handleKeyDown(event) {
    if (isNavigating) return;

    const direction = pagination.getDirectionForKeyEvent(event, document.activeElement);
    if (!direction) return;

    const links = pagination.getPaginationLinks(document);
    const targetLink = links[direction];
    if (!targetLink) return;

    event.preventDefault();
    navigateTo(targetLink);
  }

  // Capture early enough to avoid conflicting page handlers while still respecting inputs.
  document.addEventListener('keydown', handleKeyDown, true);
})();
