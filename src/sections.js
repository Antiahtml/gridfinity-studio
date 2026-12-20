// Secciones plegables del panel lateral. El título de cada sección pasa a ser
// un botón que la abre o la cierra; lo que queda plegado se recuerda en el
// navegador. Todas empiezan abiertas.

const KEY = 'gridfinity-closed-sections';

function load() {
  try { return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]')); } catch { return new Set(); }
}

function store(closed) {
  try { localStorage.setItem(KEY, JSON.stringify([...closed])); } catch { /* sin almacenamiento */ }
}

/** @param {ParentNode} root */
export function initSections(root = document) {
  const closed = load();
  let n = 0;
  for (const section of root.querySelectorAll('.panel .group')) {
    const h2 = section.querySelector(':scope > h2');
    if (!h2) continue;
    const form = section.closest('form');
    const key = `${form?.id || form?.dataset.panel || 'panel'}:${h2.textContent.trim()}`;
    const id = `section-body-${++n}`;

    // todo lo que va después del título, dentro de un contenedor que se pliega
    const body = document.createElement('div');
    body.className = 'group-body';
    body.id = id;
    const inner = document.createElement('div');
    inner.className = 'group-inner';
    body.append(inner);
    while (h2.nextSibling) inner.append(h2.nextSibling);
    section.append(body);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'group-toggle';
    button.setAttribute('aria-controls', id);
    button.append(...h2.childNodes);
    h2.append(button);

    const set = (open) => {
      section.classList.toggle('is-closed', !open);
      button.setAttribute('aria-expanded', String(open));
      body.inert = !open;
    };
    set(!closed.has(key));
    button.addEventListener('click', () => {
      const open = section.classList.contains('is-closed');
      set(open);
      if (open) closed.delete(key);
      else closed.add(key);
      store(closed);
    });
  }
}
