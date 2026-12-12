import { closeNav } from '../layouts/nav';

/**
 * Opens/closes the search bar and switches the page content with the results.
 */

const searchBar = document.getElementById('search-bar');
const content = document.getElementById('site-content');
const resultWrapper = document.getElementById('search-result-wrapper');
const results = document.getElementById('search-results');
const input = document.getElementById('search-input');
const hints = document.getElementById('search-hints');
const btnCancel = document.getElementById('search-cancel');
const defaultOpener = document.getElementById('search-trigger');

let opener = null;

function isOpen() {
  return !searchBar.hidden;
}

function isEditable(el) {
  if (!el) {
    return false;
  }
  return (
    el.isContentEditable ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
  );
}

function showResults(visible) {
  resultWrapper.hidden = !visible;
  content.hidden = visible;
}

function open(trigger) {
  opener = trigger || defaultOpener;
  closeNav();
  searchBar.hidden = false;
  defaultOpener.setAttribute('aria-expanded', 'true');
  showResults(true);
  hints.hidden = input.value !== '';
  input.focus();
}

function close() {
  if (!isOpen()) {
    return;
  }
  results.innerHTML = '';
  input.value = '';
  hints.hidden = false;
  showResults(false);
  searchBar.hidden = true;
  defaultOpener.setAttribute('aria-expanded', 'false');
  if (opener) {
    opener.focus();
  }
  opener = null;
}

export function displaySearch() {
  if (!searchBar || !input) {
    return;
  }

  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-search-open]');
    if (trigger) {
      open(trigger);
    }
  });

  btnCancel.addEventListener('click', close);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) {
      close();
    } else if (
      e.key === '/' &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !isEditable(document.activeElement)
    ) {
      e.preventDefault();
      open(defaultOpener);
    }
  });

  input.addEventListener('input', () => {
    hints.hidden = input.value !== '';
  });
}
