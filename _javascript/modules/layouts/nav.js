const ATTR_OPEN = 'data-nav-open';
const DESKTOP = window.matchMedia('(min-width: 640px)');

export function closeNav() {
  const toggle = document.getElementById('nav-toggle');

  if (toggle) {
    toggle.setAttribute('aria-expanded', 'false');
  }
  document.body.removeAttribute(ATTR_OPEN);
}

export function initNav() {
  const toggle = document.getElementById('nav-toggle');
  const menu = document.getElementById('nav-menu');

  if (!toggle || !menu) {
    return;
  }

  const setOpen = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    document.body.toggleAttribute(ATTR_OPEN, open);
  };

  const isOpen = () => document.body.hasAttribute(ATTR_OPEN);

  toggle.addEventListener('click', () => setOpen(!isOpen()));

  menu.addEventListener('click', (e) => {
    if (e.target.closest('a')) {
      setOpen(false);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) {
      setOpen(false);
      toggle.focus();
    }
  });

  DESKTOP.addEventListener('change', (e) => {
    if (e.matches) {
      setOpen(false);
    }
  });
}
