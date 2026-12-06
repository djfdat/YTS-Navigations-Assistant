const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const pagination = require('../content/pagination.js');

function createElement(tagName, attrs = {}, children = [], textContent = '') {
  const classes = new Set((attrs.class || '').split(/\s+/).filter(Boolean));
  const element = {
    tagName: tagName.toUpperCase(),
    attrs: { ...attrs },
    children: [],
    parentElement: null,
    isContentEditable: attrs.contenteditable === '' || attrs.contenteditable === 'true',
    get textContent() {
      if (this.children.length === 0) return textContent;
      return this.children.map((child) => child.textContent).join('');
    },
    get href() {
      const raw = this.getAttribute('href');
      if (!raw) return '';
      if (/^https?:\/\//i.test(raw)) return raw;
      return `https://yts.pw${raw.startsWith('/') ? raw : `/${raw}`}`;
    },
    get previousElementSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.children.indexOf(this);
      return idx > 0 ? this.parentElement.children[idx - 1] : null;
    },
    get nextElementSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.children.indexOf(this);
      return idx >= 0 && idx < this.parentElement.children.length - 1
        ? this.parentElement.children[idx + 1]
        : null;
    },
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
    },
    matches(selectorList) {
      return selectorList.split(',').some((rawSelector) => {
        const selector = rawSelector.trim();
        if (!selector) return false;
        if (selector === '[contenteditable]:not([contenteditable="false"])') {
          return (
            Object.prototype.hasOwnProperty.call(this.attrs, 'contenteditable') &&
            this.attrs.contenteditable !== 'false'
          );
        }
        const tagMatch = selector.match(/^([a-z]+)/i);
        if (tagMatch && this.tagName !== tagMatch[1].toUpperCase()) return false;

        for (const classMatch of selector.matchAll(/\.([a-zA-Z0-9_-]+)/g)) {
          if (!classes.has(classMatch[1])) return false;
        }
        for (const attrMatch of selector.matchAll(/\[([^=\]]+)(?:="([^"]*)")?\]/g)) {
          const [, attrName, expected] = attrMatch;
          const actual = this.getAttribute(attrName);
          if (actual === null) return false;
          if (expected !== undefined && actual !== expected) return false;
        }
        return true;
      });
    },
    closest(selector) {
      let current = this;
      while (current) {
        if (current.matches(selector)) return current;
        current = current.parentElement;
      }
      return null;
    },
    querySelectorAll(selectorList) {
      const results = [];
      const selectors = selectorList.split(',').map((s) => s.trim());
      const visit = (node) => {
        for (const child of node.children) {
          if (
            selectors.some((sel) => {
              if (sel.includes(' ')) {
                const [parentSel, childSel] = sel.split(/\s+/);
                return child.matches(childSel) && Boolean(child.parentElement?.closest(parentSel));
              }
              return child.matches(sel);
            })
          ) {
            results.push(child);
          }
          visit(child);
        }
      };
      visit(this);
      return results;
    },
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
  };

  for (const child of children) {
    child.parentElement = element;
    element.children.push(child);
  }
  return element;
}

function buildPaginationDoc(items, ulClass = 'tsc_pagination tsc_paginationA tsc_paginationA01') {
  const listItems = items.map((item) => {
    const link = item.noLink
      ? createElement('span', {}, [], item.text)
      : createElement('a', item.attrs || {}, [], item.text);
    return createElement('li', item.liAttrs || {}, [link]);
  });
  const ul = createElement('ul', { class: ulClass }, listItems);
  return createElement('div', { id: 'root' }, [ul]);
}

test('isEligiblePath matches YTS browse-movies paths only', () => {
  assert.equal(pagination.isEligiblePath('/browse-movies'), true);
  assert.equal(pagination.isEligiblePath('/browse-movies/'), true);
  assert.equal(pagination.isEligiblePath('/browse-movies/0/all/all/0/latest/0/all'), true);
  assert.equal(pagination.isEligiblePath('/BROWSE-MOVIES/matrix/all/1080p/0/latest/0/all'), true);

  assert.equal(pagination.isEligiblePath('/'), false);
  assert.equal(pagination.isEligiblePath('/movies/inception-2010'), false);
  assert.equal(pagination.isEligiblePath('/trending-movies'), false);
  assert.equal(pagination.isEligiblePath('/browse-movies-extra'), false);
  assert.equal(pagination.isEligiblePath(''), false);
});

test('resolves explicit Previous and Next links while ignoring First and Last', () => {
  const doc = buildPaginationDoc([
    { text: '« First', attrs: { href: '/browse-movies?page=1' } },
    { text: '« Previous', attrs: { href: '/browse-movies?page=9' } },
    { text: '9', attrs: { href: '/browse-movies?page=9' } },
    { text: '10', attrs: { href: '/browse-movies?page=10', class: 'current' } },
    { text: '11', attrs: { href: '/browse-movies?page=11' } },
    { text: 'Next »', attrs: { href: '/browse-movies?page=11' } },
    { text: 'Last »', attrs: { href: '/browse-movies?page=50' } }
  ]);

  const { previous, next } = pagination.getPaginationLinks(doc);
  assert.equal(previous.getAttribute('href'), '/browse-movies?page=9');
  assert.equal(next.getAttribute('href'), '/browse-movies?page=11');
});

test('handles first page without treating First as Previous', () => {
  const doc = buildPaginationDoc([
    { text: '« First', attrs: { href: '/browse-movies?page=1' } },
    { text: '1', attrs: { href: '/browse-movies?page=1', class: 'current' } },
    { text: '2', attrs: { href: '/browse-movies?page=2' } },
    { text: 'Next »', attrs: { href: '/browse-movies?page=2' } },
    { text: 'Last »', attrs: { href: '/browse-movies?page=50' } }
  ]);

  const { previous, next } = pagination.getPaginationLinks(doc);
  assert.equal(previous, null);
  assert.equal(next.getAttribute('href'), '/browse-movies?page=2');
});

test('handles last page cleanly with null Next', () => {
  const doc = buildPaginationDoc([
    { text: '« First', attrs: { href: '/browse-movies?page=1' } },
    { text: '« Previous', attrs: { href: '/browse-movies?page=49' } },
    { text: '49', attrs: { href: '/browse-movies?page=49' } },
    { text: '50', attrs: { href: '/browse-movies?page=50', class: 'current' } }
  ]);

  const { previous, next } = pagination.getPaginationLinks(doc);
  assert.equal(previous.getAttribute('href'), '/browse-movies?page=49');
  assert.equal(next, null);
});

test('falls back to adjacent numeric siblings when Previous/Next labels are absent', () => {
  const doc = buildPaginationDoc([
    { text: '1', attrs: { href: '/browse-movies?page=1' } },
    { text: '2', attrs: { href: '/browse-movies?page=2', class: 'current' } },
    { text: '3', attrs: { href: '/browse-movies?page=3' } }
  ]);

  const { previous, next } = pagination.getPaginationLinks(doc);
  assert.equal(previous.getAttribute('href'), '/browse-movies?page=1');
  assert.equal(next.getAttribute('href'), '/browse-movies?page=3');
});

test('ignores disabled links, placeholder hrefs, and ellipsis items', () => {
  const doc = buildPaginationDoc([
    { text: '« Previous', attrs: { href: '/browse-movies?page=1' }, liAttrs: { class: 'disabled' } },
    { text: '...', attrs: { href: '/browse-movies?page=4' } },
    { text: '5', attrs: { href: 'javascript:void(0)', class: 'current' } },
    { text: 'Next »', attrs: { href: '#' } },
    { text: '6', attrs: { href: '/browse-movies?page=6', 'aria-disabled': 'true' } }
  ]);

  const { previous, next } = pagination.getPaginationLinks(doc);
  assert.equal(previous, null);
  assert.equal(next, null);
});

test('supports rel and aria-label pagination markers', () => {
  const doc = buildPaginationDoc(
    [
      { text: 'Back', attrs: { href: '/browse-movies?page=2', rel: 'prev' } },
      { text: '3', attrs: { href: '/browse-movies?page=3', 'aria-current': 'page' } },
      { text: 'Forward', attrs: { href: '/browse-movies?page=4', 'aria-label': 'Next page' } }
    ],
    'pagination'
  );

  const { previous, next } = pagination.getPaginationLinks(doc);
  assert.equal(previous.getAttribute('href'), '/browse-movies?page=2');
  assert.equal(next.getAttribute('href'), '/browse-movies?page=4');
});

test('returns nulls when no pagination container exists', () => {
  const doc = createElement('div', {}, [createElement('div', { class: 'browse-movie-wrap' })]);
  assert.deepEqual(pagination.getPaginationLinks(doc), { previous: null, next: null });
});

test('getDirectionForKeyEvent enforces arrow keys, modifiers, and input guards', () => {
  const body = createElement('body');
  const input = createElement('input', { type: 'search' });
  const select = createElement('select');
  const editable = createElement('div', { contenteditable: 'true' });

  const makeEvent = (overrides = {}) => ({
    key: 'ArrowRight',
    repeat: false,
    defaultPrevented: false,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    shiftKey: false,
    target: body,
    composedPath: () => [overrides.target || body],
    ...overrides
  });

  assert.equal(pagination.getDirectionForKeyEvent(makeEvent({ key: 'ArrowLeft' })), 'previous');
  assert.equal(pagination.getDirectionForKeyEvent(makeEvent({ key: 'ArrowRight' })), 'next');
  assert.equal(pagination.getDirectionForKeyEvent(makeEvent({ key: 'ArrowUp' })), null);
  assert.equal(pagination.getDirectionForKeyEvent(makeEvent({ key: 'a' })), null);

  for (const flag of ['repeat', 'defaultPrevented', 'ctrlKey', 'altKey', 'metaKey', 'shiftKey']) {
    assert.equal(pagination.getDirectionForKeyEvent(makeEvent({ [flag]: true })), null);
  }

  assert.equal(pagination.getDirectionForKeyEvent(makeEvent({ target: input })), null);
  assert.equal(pagination.getDirectionForKeyEvent(makeEvent({ target: select })), null);
  assert.equal(pagination.getDirectionForKeyEvent(makeEvent({ target: editable })), null);
  assert.equal(pagination.getDirectionForKeyEvent(makeEvent(), input), null);
});

test('content script navigates once per keypress and locks until reset', () => {
  const doc = buildPaginationDoc([
    { text: '« Previous', attrs: { href: '/browse-movies?page=1' } },
    { text: '2', attrs: { href: '/browse-movies?page=2', class: 'current' } },
    { text: 'Next »', attrs: { href: '/browse-movies?page=3' } }
  ]);

  const clicks = [];
  const assignments = [];
  const { previous, next } = pagination.getPaginationLinks(doc);
  previous.click = () => clicks.push('prev');
  next.click = () => {
    throw new Error('click blocked');
  };

  let keydownHandler = null;
  let scheduledReset = null;
  const body = createElement('body');
  const sandbox = {
    YTSNavPagination: pagination,
    window: {
      location: {
        pathname: '/browse-movies/0/all/all/0/latest/0/all',
        assign: (url) => assignments.push(url)
      },
      setTimeout: (fn) => {
        scheduledReset = fn;
        return 1;
      },
      clearTimeout: () => {}
    },
    document: {
      activeElement: body,
      querySelectorAll: (sel) => doc.querySelectorAll(sel),
      addEventListener: (type, fn) => {
        if (type === 'keydown') keydownHandler = fn;
      }
    }
  };
  sandbox.globalThis = sandbox;

  const contentSource = fs.readFileSync(
    path.join(__dirname, '..', 'content', 'content.js'),
    'utf8'
  );
  vm.runInNewContext(contentSource, sandbox);
  assert.equal(typeof keydownHandler, 'function');

  let prevented = 0;
  const fireKey = (key) =>
    keydownHandler({
      key,
      repeat: false,
      defaultPrevented: false,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      shiftKey: false,
      target: body,
      composedPath: () => [body],
      preventDefault: () => {
        prevented += 1;
      }
    });

  // First ArrowLeft clicks previous and locks navigation.
  fireKey('ArrowLeft');
  fireKey('ArrowLeft');
  assert.deepEqual(clicks, ['prev']);
  assert.equal(prevented, 1);

  // After lock resets, ArrowRight falls back to location.assign if click() throws.
  scheduledReset();
  fireKey('ArrowRight');
  assert.deepEqual(assignments, ['https://yts.pw/browse-movies?page=3']);
  assert.equal(prevented, 2);
});
