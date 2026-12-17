import '@fontsource/zilla-slab/600.css';
import '@fontsource/zilla-slab/700.css';
import '@fontsource/work-sans/400.css';
import '@fontsource/work-sans/500.css';
import '@fontsource/work-sans/600.css';
import './style.css';

import { api, ApiError, UNLOCK_AT_FALLBACK, type Note, type NoteStub, type TreeInfo, type TreeListItem } from './api';
import { ORNAMENTS, renderOrnamentIcons, type OrnamentType } from './scene/ornaments';
import type { World } from './scene/world';
import { storage } from './storage';
import { closeModal, confetti, countdown, h, modal, toast } from './ui';

const stage = document.getElementById('stage')!;
const ui = document.getElementById('ui')!;
let world: World | null = null;
let icons: Partial<Record<OrnamentType, string>> = {};
let stopCountdown: (() => void) | null = null;

// ---------- 3D (lazy, with a graceful fallback) ----------

async function initWorld() {
  try {
    const { World } = await import('./scene/world');
    world = new World(stage);
    icons = renderOrnamentIcons();
  } catch (err) {
    console.warn('WebGL no disponible', err);
    document.body.classList.add('no-webgl');
    stage.append(h('img', { src: '/hiker.png', alt: '', class: 'fallback-hiker' }));
  }
}

// ---------- Routing ----------

function currentCode(): string | null {
  const m = location.pathname.match(/^\/a\/([A-Za-z0-9]{4,10})\/?$/);
  return m ? m[1].toUpperCase() : null;
}

function navigate(path: string) {
  history.pushState({}, '', path + location.search);
  route();
}
window.addEventListener('popstate', () => route());

function route() {
  closeModal();
  stopCountdown?.();
  stopCountdown = null;
  if (world) world.onOrnamentClick = null;
  const code = currentCode();
  if (code) void treePage(code);
  else homePage();
}

function treeLink(code: string) {
  return `${location.origin}/a/${code}`;
}

// ---------- Home ----------

const DEMO: NoteStub[] = (['mochila', 'brujula', 'bota', 'linterna', 'pina', 'montana'] as OrnamentType[])
  .flatMap((o, i) => [0, 1, 2].map((k) => ({ id: `demo-${i}-${k}`, ornament: o, slot: i * 3 + k })))
  .map((n, i) => ({ ...n, slot: i }));

function homePage() {
  document.title = 'Arbolito de la Tribu 🌲 Tribu Sin Guía';
  world?.setOrnaments(DEMO);
  world?.setGlow(false);
  if (world) world.onOrnamentClick = () => toast('Crea tu arbolito para recibir notas como esta 🎒');

  const cd = countdown(new Date(UNLOCK_AT_FALLBACK), 0, () => homePage());
  stopCountdown = cd.stop;

  const owned = Object.entries(storage.owned());
  const tribeButton = h('button', { class: 'btn secondary', onClick: () => void tribeModal() }, '🌲 Ver los arbolitos de la tribu');
  ui.replaceChildren(
    h(
      'section',
      { class: 'hero' },
      h('h1', {}, 'Deja que la tribu llene tu arbolito.'),
      h('p', {}, 'Te cuelgan notas escondidas en adornos de sendero. Las abres el 25 de diciembre.'),
    ),
    h(
      'section',
      { class: 'dock' },
      cd.isDone()
        ? h('p', { class: 'cd-caption' }, '¡Ya es 25! Las notas están abiertas 🎉')
        : h('div', { class: 'cd-wrap' }, h('p', { class: 'cd-caption' }, 'Las notas se abren en'), cd.el),
      h('button', { class: 'btn primary', onClick: createTreeModal }, 'Crear mi arbolito'),
      tribeButton,
      h(
        'div',
        { class: 'pill-row' },
        ...owned.map(([code, t]) =>
          h('button', { class: 'pill', onClick: () => navigate(`/a/${code}`) }, '🏡 Ir a mi arbolito ', h('strong', {}, t.name)),
        ),
        owned.length
          ? null
          : h('button', { class: 'pill', onClick: () => enterModal() }, '🔑 ¿Ya tienes un arbolito? ', h('strong', {}, 'Entra con tu PIN')),
      ),
    ),
  );
  api
    .listTrees()
    .then((trees) => {
      if (trees.length) tribeButton.textContent = `🌲 Ver los arbolitos de la tribu (${trees.length})`;
    })
    .catch(() => {});
}

function tribePill(label = '🌲 La tribu') {
  return h('button', { class: 'pill', onClick: () => void tribeModal() }, label);
}

// ---------- Tribe directory ----------

const normalize = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

const AVATAR_COLORS = ['#a14e1a', '#1f4a3a', '#b07d1f', '#5b7b4a', '#7a3b2e', '#2f5d6b'];
function avatar(name: string) {
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const el = h('span', { class: 'avatar' }, initials || '🌲');
  el.style.background = AVATAR_COLORS[hash % AVATAR_COLORS.length];
  return el;
}

async function tribeModal() {
  const list = h('ul', { class: 'tribe-list' }, h('li', { class: 'muted empty' }, 'Buscando a la tribu…'));
  const search = h('input', { type: 'search', class: 'search', placeholder: 'Buscar por nombre…', 'aria-label': 'Buscar por nombre' });
  const subtitle = h('p', { class: 'muted' }, 'Toca a alguien para ir a su arbolito y dejarle una nota.');
  modal(h('div', { class: 'form' }, h('h2', {}, 'Arbolitos de la tribu 🌲'), subtitle, search, list), { className: 'modal-tribe' });

  let trees: TreeListItem[] = [];
  try {
    trees = await api.listTrees();
  } catch (err) {
    list.replaceChildren(h('li', { class: 'muted empty' }, err instanceof Error ? err.message : 'No se pudo cargar la lista.'));
    return;
  }
  const owned = storage.owned();
  const wrote = new Set(storage.wroteTo());
  const others = trees.filter((t) => !owned[t.code]);
  const pending = others.filter((t) => !wrote.has(t.code)).length;
  subtitle.textContent =
    trees.length === 0
      ? 'Todavía nadie ha creado su arbolito. ¡Sé el primero!'
      : `${trees.length} ${trees.length === 1 ? 'arbolito' : 'arbolitos'} en la tribu` +
        (wrote.size && others.length ? ` · te faltan ${pending} por escribir` : '. Toca a alguien para dejarle una nota.');

  const render = () => {
    const q = normalize(search.value);
    const items = trees.filter((t) => normalize(t.name).includes(q));
    if (!items.length) {
      list.replaceChildren(h('li', { class: 'muted empty' }, trees.length ? 'No hay nadie con ese nombre 🤔' : '🌱'));
      return;
    }
    list.replaceChildren(
      ...items.map((t) =>
        h(
          'li',
          {},
          h(
            'button',
            { class: 'tribe-item', type: 'button', onClick: () => navigate(`/a/${t.code}`) },
            avatar(t.name),
            h(
              'span',
              { class: 'tribe-text' },
              h('span', { class: 'tribe-name' }, t.name, owned[t.code] ? h('small', {}, ' · tú') : null),
              h('span', { class: 'tribe-meta' }, `${t.notes} ${t.notes === 1 ? 'nota' : 'notas'}`),
            ),
            wrote.has(t.code)
              ? h('span', { class: 'badge done' }, '✓ Ya le escribiste')
              : owned[t.code]
                ? h('span', { class: 'badge' }, 'Tu arbolito')
                : h('span', { class: 'badge go' }, 'Dejar nota ›'),
          ),
        ),
      ),
    );
  };
  search.addEventListener('input', render);
  render();
}

// ---------- Create / enter / share ----------

function pinInput(name: string, label: string) {
  return h(
    'label',
    { class: 'field' },
    h('span', {}, label),
    h('input', {
      name,
      type: 'password',
      inputmode: 'numeric',
      pattern: '[0-9]{4}',
      maxlength: 4,
      autocomplete: 'off',
      required: true,
      class: 'pin',
      placeholder: '••••',
    }),
  );
}

function setBusy(form: HTMLFormElement, busy: boolean, text?: string) {
  const btn = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  btn.disabled = busy;
  if (text) btn.textContent = text;
}

function formError(form: HTMLFormElement, msg: string) {
  form.querySelector('.form-error')!.textContent = msg;
}

function createTreeModal() {
  const form = h(
    'form',
    { class: 'form', novalidate: true },
    h('h2', {}, 'Crea tu arbolito 🌲'),
    h('p', { class: 'muted' }, 'Pon tu nombre como te conoce la tribu y elige un PIN de 4 números. Con tu nombre y tu PIN abrirás tus notas.'),
    h(
      'label',
      { class: 'field' },
      h('span', {}, 'Tu nombre'),
      h('input', { name: 'name', maxlength: 40, required: true, autocomplete: 'nickname', placeholder: 'Ej: Luisa la Exploradora' }),
    ),
    h('div', { class: 'row' }, pinInput('pin', 'Tu PIN'), pinInput('pin2', 'Repite el PIN')),
    h('p', { class: 'form-error', role: 'alert' }),
    h('button', { class: 'btn primary wide', type: 'submit' }, 'Crear mi arbolito'),
  );
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const data = new FormData(form);
    const name = String(data.get('name') ?? '').trim();
    const pin = String(data.get('pin') ?? '');
    const pin2 = String(data.get('pin2') ?? '');
    if (!name) return formError(form, 'Escribe tu nombre.');
    if (!/^\d{4}$/.test(pin)) return formError(form, 'El PIN debe tener exactamente 4 números.');
    if (pin !== pin2) return formError(form, 'Los dos PIN no coinciden.');
    setBusy(form, true, 'Plantando tu arbolito…');
    try {
      const res = await api.createTree(name, pin);
      storage.saveOwned(res.code, res.token, res.name);
      if (!storage.author()) storage.saveAuthor(res.name);
      confetti();
      shareModal(res.code, res.name, true);
    } catch (err) {
      formError(form, err instanceof ApiError ? err.message : 'No se pudo crear. Intenta otra vez.');
      setBusy(form, false, 'Crear mi arbolito');
    }
  });
  modal(form);
}

function shareModal(code: string, name: string, justCreated = false) {
  const link = treeLink(code);
  const text = `🌲🥾 Déjame una nota en mi arbolito de la Tribu Sin Guía. ¡La abro el 25 de diciembre! ${link}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast('Enlace copiado ✅');
    } catch {
      toast(link, 6000);
    }
  };
  const content = h(
    'div',
    { class: 'form' },
    h('h2', {}, justCreated ? '¡Tu arbolito está listo! 🎉' : 'Comparte tu arbolito'),
    h('p', { class: 'muted' }, 'Manda este enlace al grupo de la tribu para que te cuelguen notas.'),
    h('div', { class: 'linkbox' }, h('input', { value: link, readonly: true, 'aria-label': 'Enlace' }), h('button', { class: 'btn small', type: 'button', onClick: copy }, 'Copiar')),
    h(
      'a',
      { class: 'btn whatsapp wide', href: `https://wa.me/?text=${encodeURIComponent(text)}`, target: '_blank', rel: 'noopener' },
      'Compartir por WhatsApp',
    ),
    typeof navigator.share === 'function'
      ? h('button', { class: 'btn ghost wide', type: 'button', onClick: () => navigator.share({ title: `El arbolito de ${name}`, text, url: link }).catch(() => {}) }, 'Más opciones para compartir')
      : null,
    h(
      'div',
      { class: 'keycard' },
      h('small', {}, '🔑 Para entrar desde otro celular solo necesitas tu nombre ', h('strong', {}, name), ' y tu PIN. ¡No olvides tu PIN!'),
    ),
    justCreated ? h('button', { class: 'btn primary wide', type: 'button', onClick: () => navigate(`/a/${code}`) }, 'Ir a mi arbolito') : null,
  );
  modal(content, { onClose: justCreated && !currentCode() ? () => navigate(`/a/${code}`) : undefined });
}

/** Owner login. On a tree page only the PIN is needed; from home, name + PIN. */
function enterModal(tree?: { code: string; name: string }) {
  const form = h(
    'form',
    { class: 'form', novalidate: true },
    h('h2', {}, tree ? `¿Eres ${tree.name}? 🔑` : 'Entra a tu arbolito 🔑'),
    h('p', { class: 'muted' }, tree ? 'Escribe tu PIN de 4 números.' : 'Escribe tu nombre (como creaste tu arbolito) y tu PIN.'),
    tree
      ? null
      : h(
          'label',
          { class: 'field' },
          h('span', {}, 'Tu nombre'),
          h('input', { name: 'name', maxlength: 40, required: true, autocomplete: 'nickname', placeholder: 'Ej: Luisa la Exploradora' }),
        ),
    pinInput('pin', 'Tu PIN'),
    h('p', { class: 'form-error', role: 'alert' }),
    h('button', { class: 'btn primary wide', type: 'submit' }, 'Entrar'),
  );
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const data = new FormData(form);
    const name = String(data.get('name') ?? '').trim();
    const pin = String(data.get('pin') ?? '');
    if (!tree && !name) return formError(form, 'Escribe tu nombre.');
    if (!/^\d{4}$/.test(pin)) return formError(form, 'El PIN tiene 4 números.');
    setBusy(form, true, 'Entrando…');
    try {
      const res = tree ? await api.ownerLogin(tree.code, pin) : await api.loginByName(name, pin);
      if (res.ok) {
        storage.saveOwned(res.code, res.token, res.name);
        closeModal();
        toast(`¡Hola, ${res.name}! 🥾`);
        if (currentCode() === res.code) route();
        else navigate(`/a/${res.code}`);
        return;
      }
      if (res.error === 'nombre_no_existe') formError(form, 'No encontramos un arbolito con ese nombre. Escríbelo igual que cuando lo creaste.');
      else if (res.error === 'arbol_no_existe') formError(form, 'No encontramos ese arbolito.');
      else if (res.error === 'bloqueado') formError(form, 'Demasiados intentos. Espera 15 minutos e intenta otra vez.');
      else formError(form, `PIN incorrecto. Te quedan ${res.remaining} intentos.`);
    } catch (err) {
      formError(form, err instanceof ApiError ? err.message : 'No se pudo entrar. Intenta otra vez.');
    }
    setBusy(form, false, 'Entrar');
  });
  modal(form);
}

function helpModal() {
  modal(
    h(
      'div',
      { class: 'form help' },
      h('h2', {}, '¿Cómo funciona?'),
      h(
        'ol',
        { class: 'steps' },
        h('li', {}, h('strong', {}, 'Crea tu arbolito'), ' con tu nombre y un PIN de 4 números.'),
        h('li', {}, h('strong', {}, 'Comparte tu enlace'), ' en el grupo de la tribu.'),
        h('li', {}, 'En ', h('strong', {}, '“Ver los arbolitos de la tribu”'), ' encuentras a todos: entra al de cada uno y cuélgale una nota en un adorno de sendero.'),
        h('li', {}, 'El ', h('strong', {}, '25 de diciembre a las 00:00'), ' (hora de Colombia) abres tus notas.'),
      ),
      h('p', { class: 'muted' }, '¿Cambiaste de celular? Entra con tu nombre y tu PIN.'),
      h('button', { class: 'btn primary wide', type: 'button', onClick: () => closeModal() }, '¡Entendido!'),
    ),
  );
}

// ---------- Tree page ----------

async function treePage(code: string) {
  ui.replaceChildren(h('section', { class: 'hero' }, h('p', { class: 'loading' }, 'Buscando el arbolito…')));
  world?.setOrnaments([]);
  let tree: TreeInfo | null;
  try {
    tree = await api.getTree(code);
  } catch (err) {
    ui.replaceChildren(
      h('section', { class: 'hero' }, h('h1', {}, 'Se nos perdió el camino'), h('p', {}, err instanceof Error ? err.message : '')),
      h('section', { class: 'dock' }, h('button', { class: 'btn primary', onClick: () => route() }, 'Intentar otra vez')),
    );
    return;
  }
  if (currentCode() !== code) return; // user navigated away
  if (!tree) {
    ui.replaceChildren(
      h('section', { class: 'hero' }, h('h1', {}, 'Este arbolito no existe 🍂'), h('p', {}, 'Revisa que el enlace esté completo.')),
      h('section', { class: 'dock' }, h('button', { class: 'btn primary', onClick: () => navigate('/') }, 'Crear mi arbolito')),
    );
    return;
  }

  const owned = storage.ownedTree(code);
  let isOwner = false;
  if (owned) {
    isOwner = await api.isOwner(code, owned.token).catch(() => false);
    if (!isOwner) storage.forgetOwned(code);
  }
  const offset = new Date(tree.server_now).getTime() - Date.now();
  const unlockAt = new Date(tree.unlock_at);
  const unlocked = () => Date.now() + offset >= unlockAt.getTime();

  document.title = `El arbolito de ${tree.name} 🌲`;
  world?.setOrnaments(tree.notes);
  world?.setGlow(unlocked() && isOwner);

  if (isOwner) await ownerView(tree, owned!.token, unlockAt, offset, unlocked());
  else visitorView(tree, unlockAt, offset, unlocked());
}

function visitorView(tree: TreeInfo, unlockAt: Date, offset: number, unlocked: boolean) {
  const count = tree.notes.length;
  const countText = h(
    'p',
    {},
    count === 0 ? 'Aún no tiene notas. ¡Cuelga la primera!' : `${count} ${count === 1 ? 'nota colgada' : 'notas colgadas'} esperando el 25.`,
  );
  if (world) world.onOrnamentClick = () => toast(`Esta nota es solo para ${tree.name} 🤫`);

  const cd = countdown(unlockAt, offset, () => route());
  stopCountdown = cd.stop;
  ui.replaceChildren(
    h('section', { class: 'hero' }, h('h1', {}, `El arbolito de ${tree.name}`), countText),
    h(
      'section',
      { class: 'dock' },
      unlocked
        ? h('p', { class: 'cd-caption' }, `¡Las notas de ${tree.name} ya se abrieron! 🎉`)
        : h('div', { class: 'cd-wrap' }, h('p', { class: 'cd-caption' }, 'Sus notas se abren en'), cd.el),
      h('button', { class: 'btn primary', onClick: () => noteModal(tree, (stub) => {
        tree.notes.push(stub);
        const n = tree.notes.length;
        countText.textContent = `${n} ${n === 1 ? 'nota colgada' : 'notas colgadas'} esperando el 25.`;
      }) }, 'Dejar una nota'),
      h('div', { class: 'pill-row' },
        tribePill(),
        Object.keys(storage.owned()).length === 0
          ? h('button', { class: 'pill', onClick: () => navigate('/') }, '➕ Crear el mío')
          : null,
        h('button', { class: 'pill', onClick: () => enterModal(tree) }, '🔑 ¿Es tu arbolito?'),
      ),
    ),
  );
}

async function ownerView(tree: TreeInfo, token: string, unlockAt: Date, offset: number, unlocked: boolean) {
  const count = tree.notes.length;
  if (!unlocked) {
    if (world) world.onOrnamentClick = () => toast('Paciencia, caminante 🥾 Esta nota se abre el 25 de diciembre.');
    const cd = countdown(unlockAt, offset, () => route());
    stopCountdown = cd.stop;
    ui.replaceChildren(
      h(
        'section',
        { class: 'hero' },
        h('h1', {}, `Tu arbolito, ${tree.name}`),
        h('p', {}, count === 0 ? 'Todavía no tienes notas. ¡Comparte tu enlace con la tribu!' : `Tienes ${count} ${count === 1 ? 'nota esperándote' : 'notas esperándote'}.`),
      ),
      h(
        'section',
        { class: 'dock' },
        h('div', { class: 'cd-wrap' }, h('p', { class: 'cd-caption' }, 'Tus notas se abren en'), cd.el),
        h('button', { class: 'btn primary', onClick: () => shareModal(tree.code, tree.name) }, 'Compartir mi arbolito'),
        h('div', { class: 'pill-row' }, tribePill('🌲 Escríbele a la tribu')),
      ),
    );
    return;
  }

  // Unlocked: load the real notes
  let notes: Note[] = [];
  try {
    const res = await api.getNotes(tree.code, token);
    if (!res.locked) notes = res.notes;
  } catch (err) {
    toast(err instanceof Error ? err.message : 'No se pudieron cargar tus notas');
  }
  const opened = new Set(storage.opened(tree.code));
  for (const n of notes) if (opened.has(n.id)) world?.setOpened(n.id, true);

  const progress = h('p', {});
  const updateProgress = () => {
    const done = notes.filter((n) => opened.has(n.id)).length;
    progress.textContent =
      notes.length === 0
        ? 'No te dejaron notas esta vez… ¡pero la tribu te quiere igual! 🌲'
        : done < notes.length
          ? `Toca un adorno para abrir tu nota · ${done}/${notes.length} abiertas`
          : `¡Abriste todas tus notas! (${notes.length}) 💛`;
  };
  updateProgress();

  const open = async (id: string) => {
    const note = notes.find((n) => n.id === id);
    if (!note) return;
    world?.focusOrnament(id);
    await new Promise((r) => setTimeout(r, 450));
    await world?.popOrnament(id);
    confetti();
    postcard(tree, note, token, () => {
      opened.add(id);
      storage.markOpened(tree.code, id);
      world?.setOpened(id, true);
      updateProgress();
    }, () => {
      notes = notes.filter((n) => n.id !== id);
      world?.removeOrnament(id);
      updateProgress();
    });
  };
  if (world) world.onOrnamentClick = (id) => void open(id);

  ui.replaceChildren(
    h('section', { class: 'hero' }, h('h1', {}, `¡Llegó el día, ${tree.name}! 🎄`), progress),
    h(
      'section',
      { class: 'dock' },
      notes.length
        ? h('button', {
            class: 'btn primary',
            onClick: () => {
              const next = notes.find((n) => !opened.has(n.id)) ?? notes[0];
              void open(next.id);
            },
          }, 'Abrir una nota')
        : null,
      h('div', { class: 'pill-row' },
        h('button', { class: 'pill', onClick: () => shareModal(tree.code, tree.name) }, '🔗 Compartir'),
        tribePill(),
      ),
    ),
  );
}

// ---------- Leave a note ----------

function noteModal(tree: TreeInfo, onAdded: (stub: NoteStub) => void) {
  const counter = h('span', { class: 'counter' }, '0/600');
  const textarea = h('textarea', { name: 'message', maxlength: 600, rows: 5, required: true, placeholder: 'Escribe algo bonito para tu compañero de sendero…' });
  textarea.addEventListener('input', () => (counter.textContent = `${textarea.value.length}/600`));
  const picker = h(
    'div',
    { class: 'picker', role: 'radiogroup', 'aria-label': 'Elige tu adorno' },
    ...ORNAMENTS.map((o, i) =>
      h(
        'label',
        { class: 'choice' },
        h('input', { type: 'radio', name: 'ornament', value: o.type, checked: i === 0 }),
        icons[o.type] ? h('img', { src: icons[o.type]!, alt: '' }) : h('span', { class: 'choice-dot' }),
        h('span', {}, o.label),
      ),
    ),
  );
  const form = h(
    'form',
    { class: 'form', novalidate: true },
    h('h2', {}, `Una nota para ${tree.name}`),
    h(
      'label',
      { class: 'field' },
      h('span', {}, 'Tu nombre'),
      h('input', { name: 'author', maxlength: 40, required: true, value: storage.author(), autocomplete: 'nickname', placeholder: '¿Quién la escribe?' }),
    ),
    h('label', { class: 'field' }, h('span', {}, 'Tu nota ', counter), textarea),
    h('div', { class: 'field' }, h('span', {}, 'Elige tu adorno'), picker),
    h('p', { class: 'muted small' }, `🔒 ${tree.name} podrá abrirla el 25 de diciembre.`),
    h('p', { class: 'form-error', role: 'alert' }),
    h('button', { class: 'btn primary wide', type: 'submit' }, 'Colgar mi nota'),
  );
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const data = new FormData(form);
    const author = String(data.get('author') ?? '').trim();
    const message = String(data.get('message') ?? '').trim();
    const ornament = String(data.get('ornament') ?? 'mochila') as OrnamentType;
    if (!author) return formError(form, 'Escribe tu nombre.');
    if (!message) return formError(form, 'Escribe tu nota.');
    setBusy(form, true, 'Colgando…');
    try {
      const stub = await api.addNote(tree.code, author, message, ornament);
      storage.saveAuthor(author);
      storage.markWrote(tree.code);
      closeModal();
      world?.addOrnament(stub, true);
      onAdded(stub);
      toast(`¡Tu nota quedó colgada! ${tree.name} la abrirá el 25 🎁 ¿Le escribes a alguien más? Toca "La tribu" 🌲`, 5000);
    } catch (err) {
      formError(form, err instanceof ApiError ? err.message : 'No se pudo colgar la nota. Intenta otra vez.');
      setBusy(form, false, 'Colgar mi nota');
    }
  });
  modal(form);
}

// ---------- Postcard ----------

function postcard(tree: TreeInfo, note: Note, token: string, onClose: () => void, onHidden: () => void) {
  const date = new Date(note.created_at).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', timeZone: 'America/Bogota' });
  const label = ORNAMENTS.find((o) => o.type === note.ornament)?.label ?? '';
  const hide = async () => {
    if (!confirm('¿Ocultar esta nota? Ya no aparecerá en tu arbolito.')) return;
    try {
      await api.hideNote(tree.code, token, note.id);
      handle.close();
      onHidden();
      toast('Nota ocultada');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'No se pudo ocultar');
    }
  };
  const card = h(
    'article',
    { class: 'postcard' },
    h(
      'div',
      { class: 'pc-left' },
      h('p', { class: 'pc-message' }, note.message),
      h('p', { class: 'pc-from' }, '— ', note.author),
    ),
    h(
      'div',
      { class: 'pc-right' },
      h('div', { class: 'stamp' }, icons[note.ornament] ? h('img', { src: icons[note.ornament]!, alt: label }) : h('img', { src: '/hiker.png', alt: '' })),
      h('div', { class: 'postmark' }, h('span', {}, 'TRIBU SIN GUÍA'), h('strong', {}, '25 DIC'), h('span', {}, '2026')),
      h('div', { class: 'pc-lines' },
        h('p', {}, h('small', {}, 'Para: '), tree.name),
        h('p', {}, h('small', {}, 'De: '), note.author),
        h('p', {}, h('small', {}, 'Colgada el '), date),
      ),
    ),
  );
  const handle = modal(
    h(
      'div',
      { class: 'pc-wrap' },
      card,
      h('div', { class: 'pc-actions' },
        h('button', { class: 'btn primary', type: 'button', onClick: () => handle.close() }, 'Guardar en mi corazón 💛'),
        h('button', { class: 'linklike', type: 'button', onClick: hide }, 'Ocultar esta nota'),
      ),
    ),
    { className: 'modal-postcard', onClose },
  );
}

// ---------- Boot ----------

document.getElementById('help')!.addEventListener('click', helpModal);
document.getElementById('home-link')!.addEventListener('click', (ev) => {
  ev.preventDefault();
  navigate('/');
});

void initWorld().then(route);
