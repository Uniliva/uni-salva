// Botão "modo foco": esconde a sidebar do menu e o sumário (TOC) nas páginas de docs.
// Preferência salva no localStorage; atalho de teclado: Alt+F.
const KEY = 'focus-mode';
const SEPIA_KEY = 'reading-sepia';
const SEPIA_ID = 'sepia-toggle';
const ICON_SEPIA =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>';
const BTN_ID = 'focus-mode-toggle';
const ICON_ON =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/></svg>';
const ICON_OFF =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3"/><rect x="9" y="9" width="6" height="6" rx="1"/></svg>';

function isActive(): boolean {
  return document.documentElement.dataset.focusMode === '1';
}

function render(btn: HTMLButtonElement): void {
  const on = isActive();
  btn.innerHTML = on ? ICON_OFF : ICON_ON;
  const label = on ? 'Sair do modo foco (Alt+F)' : 'Modo foco: esconder menu e sumário (Alt+F)';
  btn.title = label;
  btn.setAttribute('aria-label', label);
  btn.setAttribute('aria-pressed', String(on));
}

function setFocus(on: boolean): void {
  document.documentElement.dataset.focusMode = on ? '1' : '0';
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {}
  const btn = document.getElementById(BTN_ID) as HTMLButtonElement | null;
  if (btn) render(btn);
}

function isSepia(): boolean {
  return document.documentElement.dataset.reading === 'sepia';
}

function renderSepia(btn: HTMLButtonElement): void {
  const on = isSepia();
  btn.innerHTML = ICON_SEPIA;
  const label = on ? 'Desligar o modo leitura sépia' : 'Modo leitura em tom sépia (só no tema claro)';
  btn.title = label;
  btn.setAttribute('aria-label', label);
  btn.setAttribute('aria-pressed', String(on));
}

function setSepia(on: boolean): void {
  document.documentElement.dataset.reading = on ? 'sepia' : 'normal';
  try {
    localStorage.setItem(SEPIA_KEY, on ? '1' : '0');
  } catch {}
  const btn = document.getElementById(SEPIA_ID) as HTMLButtonElement | null;
  if (btn) renderSepia(btn);
}

function makeButton(id: string, onClick: () => void, render: (b: HTMLButtonElement) => void): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.id = id;
  btn.type = 'button';
  btn.className = 'reading-tool';
  btn.addEventListener('click', onClick);
  render(btn);
  return btn;
}

// Coloca os botões no início do lado direito da navbar. A navbar é do React e pode
// ser recriada, então esta função é idempotente e roda a cada rota e mutação relevante.
function ensureButton(): void {
  // só depois da hidratação, para não causar divergência com o HTML do servidor
  if (document.documentElement.dataset.hasHydrated !== 'true') return;
  const bar = document.querySelector('.navbar__items--right');
  if (!bar || bar.querySelector('#reading-tools')) return;
  const wrap = document.createElement('div');
  wrap.id = 'reading-tools';
  wrap.appendChild(makeButton(SEPIA_ID, () => setSepia(!isSepia()), renderSepia));
  wrap.appendChild(makeButton(BTN_ID, () => setFocus(!isActive()), render));
  // antes dos links do LinkedIn e do GitHub (primeiro item da direita)
  bar.insertBefore(wrap, bar.firstChild);
}

// Só mostra o botão em páginas com sidebar de docs. Usa data-attributes porque o Docusaurus
// reescreve o class do html a cada navegação.
function syncDocsPage(): void {
  const hasDocs = !!document.querySelector('.theme-doc-sidebar-container, .theme-doc-toc-desktop');
  document.documentElement.dataset.docsLayout = hasDocs ? '1' : '0';
}

if (typeof window !== 'undefined') {
  try {
    if (localStorage.getItem(KEY) === '1') document.documentElement.dataset.focusMode = '1';
    if (localStorage.getItem(SEPIA_KEY) === '1') document.documentElement.dataset.reading = 'sepia';
  } catch {}
  window.addEventListener('keydown', (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      setFocus(!isActive());
    }
  });
}

if (typeof window !== 'undefined') {
  // Recoloca os botões se o React recriar a navbar
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      ensureButton();
    });
  }).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-has-hydrated'],
  });
}

export function onRouteDidUpdate(): void {
  ensureButton();
  // aguarda o React montar o layout da nova rota
  requestAnimationFrame(() => setTimeout(syncDocsPage, 0));
}
