/**
 * Pure helpers for YTS browse-page eligibility, pagination discovery, and input guards.
 * Exposed as a global for content scripts and as a CommonJS module for Node tests.
 */
(function initYtsNavPagination(root, factory) {
  'use strict';

  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.YTSNavPagination = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  const ELIGIBLE_PATH_PATTERN = /^\/browse-movies(?:\/|$)/i;
  const PAGINATION_CONTAINER_SELECTORS = [
    'ul.tsc_pagination',
    '.tsc_pagination ul',
    '.tsc_pagination',
    '.pagination'
  ];
  const ACTIVE_PAGE_SELECTOR = 'a.current, li.active, [aria-current="page"]';
  const EDITABLE_SELECTOR =
    'input, textarea, select, [role="textbox"], [role="combobox"], [role="searchbox"], [role="slider"]';

  const PREV_TEXT_PATTERN =
    /^(?:(?:«|‹|←|<<)\s*)?prev(?:ious)?(?:\s*(?:«|‹|←|<<))?$|^(?:«|‹|←|<<)$/i;
  const NEXT_TEXT_PATTERN =
    /^(?:(?:»|›|→|>>)\s*)?next(?:\s*(?:»|›|→|>>))?$|^(?:»|›|→|>>)$/i;
  const BOUNDARY_OR_ELLIPSIS_PATTERN =
    /^(?:(?:«|‹|←|<<)\s*)?first$|last(?:\s*(?:»|›|→|>>))?$|^\.{2,}$|^…$/i;

  function isEligiblePath(pathname) {
    return typeof pathname === 'string' && ELIGIBLE_PATH_PATTERN.test(pathname);
  }

  function normalizeText(value) {
    return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  }

  function isDisabled(link) {
    const listItem = typeof link.closest === 'function' ? link.closest('li') : null;
    const isElementDisabled = (el) =>
      Boolean(
        el &&
          typeof el.matches === 'function' &&
          el.matches('.disabled, [aria-disabled="true"]')
      );

    return isElementDisabled(link) || isElementDisabled(listItem);
  }

  function isCurrentPageLink(link) {
    const listItem = typeof link.closest === 'function' ? link.closest('li') : null;
    const isCurrent = (el) =>
      Boolean(
        el &&
          typeof el.matches === 'function' &&
          el.matches('.current, .active, [aria-current="page"]')
      );

    return isCurrent(link) || isCurrent(listItem);
  }

  function isNavigableHref(rawHref) {
    if (typeof rawHref !== 'string') return false;
    const trimmed = rawHref.trim();
    if (!trimmed || trimmed === '#') return false;
    if (trimmed.toLowerCase().startsWith('javascript:')) return false;
    return true;
  }

  function isNavigableLink(link) {
    if (!link || typeof link.getAttribute !== 'function') return false;
    if (isDisabled(link) || isCurrentPageLink(link)) return false;
    return isNavigableHref(link.getAttribute('href'));
  }

  function classifyPaginationLink(link) {
    const rel = normalizeText(link.getAttribute('rel')).toLowerCase();
    if (rel === 'prev' || rel === 'previous') return 'previous';
    if (rel === 'next') return 'next';

    const text = normalizeText(link.textContent);
    if (PREV_TEXT_PATTERN.test(text)) return 'previous';
    if (NEXT_TEXT_PATTERN.test(text)) return 'next';

    const ariaLabel = normalizeText(link.getAttribute('aria-label')).toLowerCase();
    if (ariaLabel && !ariaLabel.includes('first') && /\bprev(?:ious)?\b/.test(ariaLabel)) {
      return 'previous';
    }
    if (ariaLabel && !ariaLabel.includes('last') && /\bnext\b/.test(ariaLabel)) {
      return 'next';
    }

    return null;
  }

  function getLinkFromSiblingItem(item) {
    if (!item || typeof item.matches !== 'function') return null;

    const link = item.matches('a') ? item : item.querySelector?.('a');
    if (!isNavigableLink(link)) return null;

    const text = normalizeText(link.textContent);
    if (BOUNDARY_OR_ELLIPSIS_PATTERN.test(text)) return null;

    return link;
  }

  function getPaginationLinksFromContainer(container) {
    if (!container || typeof container.querySelectorAll !== 'function') {
      return { previous: null, next: null };
    }

    let previous = null;
    let next = null;

    for (const link of container.querySelectorAll('a')) {
      if (!isNavigableLink(link)) continue;
      const role = classifyPaginationLink(link);
      if (role === 'previous' && !previous) previous = link;
      if (role === 'next' && !next) next = link;
      if (previous && next) break;
    }

    if (!previous || !next) {
      const activeMarker = container.querySelector?.(ACTIVE_PAGE_SELECTOR);
      const activeItem = activeMarker?.closest?.('li') || activeMarker;

      if (!previous) {
        previous = getLinkFromSiblingItem(activeItem?.previousElementSibling);
      }
      if (!next) {
        next = getLinkFromSiblingItem(activeItem?.nextElementSibling);
      }
    }

    return { previous, next };
  }

  function getPaginationLinks(rootDoc) {
    if (!rootDoc || typeof rootDoc.querySelectorAll !== 'function') {
      return { previous: null, next: null };
    }

    const seen = new Set();
    let previous = null;
    let next = null;

    for (const selector of PAGINATION_CONTAINER_SELECTORS) {
      for (const container of rootDoc.querySelectorAll(selector)) {
        if (seen.has(container)) continue;
        seen.add(container);

        const found = getPaginationLinksFromContainer(container);
        if (!previous && found.previous) previous = found.previous;
        if (!next && found.next) next = found.next;
        if (previous && next) return { previous, next };
      }
    }

    return { previous, next };
  }

  function isEditableElement(node) {
    if (!node || typeof node.closest !== 'function') return false;

    return Boolean(
      node.closest(EDITABLE_SELECTOR) ||
        node.closest('[contenteditable]:not([contenteditable="false"])') ||
        node.isContentEditable
    );
  }

  function getDirectionForKeyEvent(event, activeElement = null) {
    if (!event || event.repeat || event.defaultPrevented) return null;
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return null;

    let direction = null;
    if (event.key === 'ArrowLeft') direction = 'previous';
    else if (event.key === 'ArrowRight') direction = 'next';
    else return null;

    const path = typeof event.composedPath === 'function' ? event.composedPath() : [event.target];
    if (path.some(isEditableElement) || isEditableElement(activeElement)) {
      return null;
    }

    return direction;
  }

  return Object.freeze({
    ELIGIBLE_PATH_PATTERN,
    isEligiblePath,
    isNavigableLink,
    classifyPaginationLink,
    getPaginationLinksFromContainer,
    getPaginationLinks,
    isEditableElement,
    getDirectionForKeyEvent
  });
});
