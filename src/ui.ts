// Tiny DOM helpers: element builder, modals, toasts, countdown.

type Child = Node | string | null | undefined | false;
type Attrs = Record<string, string | number | boolean | ((ev: Event) => void) | undefined>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') {
      el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    } else if (k === 'class') {
      el.className = String(v);
    } else if (v === true) {
      el.setAttribute(k, '');
    } else {
      el.setAttribute(k, String(v));
    }
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

// ---------- Modal ----------

let openModal: { close: () => void } | null = null;

export function modal(content: HTMLElement, opts: { className?: string; onClose?: () => void } = {}) {
  openModal?.close();
  const closeBtn = h('button', { class: 'modal-close', 'aria-label': 'Cerrar', type: 'button' }, '×');
  const box = h('div', { class: `modal ${opts.className ?? ''}`, role: 'dialog', 'aria-modal': 'true' }, closeBtn, content);
  const backdrop = h('div', { class: 'backdrop' }, box);
  const close = () => {
    backdrop.classList.add('leaving');
    setTimeout(() => backdrop.remove(), 200);
    document.removeEventListener('keydown', onKey);
    if (openModal === handle) openModal = null;
    opts.onClose?.();
  };
  const onKey = (ev: KeyboardEvent) => ev.key === 'Escape' && close();
  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('pointerdown', (ev) => ev.target === backdrop && close());
  document.addEventListener('keydown', onKey);
  document.body.append(backdrop);
  const first = box.querySelector<HTMLElement>('input, textarea');
  if (first && matchMedia('(pointer: fine)').matches) setTimeout(() => first.focus(), 60);
  const handle = { close };
  openModal = handle;
  return handle;
}

export function closeModal() {
  openModal?.close();
}

// ---------- Toast ----------

export function toast(text: string, ms = 3200) {
  document.querySelector('.toast')?.remove();
  const el = h('div', { class: 'toast', role: 'status' }, text);
  document.body.append(el);
  setTimeout(() => el.classList.add('leaving'), ms);
  setTimeout(() => el.remove(), ms + 300);
}

// ---------- Countdown ----------

export function countdown(unlockAt: Date, serverOffsetMs: number, onDone: () => void) {
  const parts = ['días', 'horas', 'min', 'seg'].map((label) => {
    const value = h('span', { class: 'cd-value' }, '00');
    return { value, el: h('div', { class: 'cd-part' }, value, h('span', { class: 'cd-label' }, label)) };
  });
  const el = h('div', { class: 'countdown', 'aria-live': 'off' }, ...parts.map((p) => p.el));
  let done = false;
  let started = false;
  const update = () => {
    const left = unlockAt.getTime() - (Date.now() + serverOffsetMs);
    if (left <= 0) {
      if (!done) {
        done = true;
        clearInterval(timer);
        // Only fire when the countdown actually reaches zero while on screen.
        if (started) onDone();
      }
      return;
    }
    const s = Math.floor(left / 1000);
    const values = [Math.floor(s / 86400), Math.floor((s % 86400) / 3600), Math.floor((s % 3600) / 60), s % 60];
    values.forEach((v, i) => (parts[i].value.textContent = String(v).padStart(2, '0')));
  };
  const timer = setInterval(update, 1000);
  update();
  started = true;
  return { el, stop: () => clearInterval(timer), isDone: () => done };
}

export function confetti() {
  const colors = ['#a14e1a', '#d4a23a', '#1f4a3a', '#f5ead4', '#c0392b'];
  const wrap = h('div', { class: 'confetti' });
  for (let i = 0; i < 60; i++) {
    const piece = h('i');
    piece.style.setProperty('--x', `${(Math.random() - 0.5) * 120}vw`);
    piece.style.setProperty('--y', `${-30 - Math.random() * 60}vh`);
    piece.style.setProperty('--r', `${Math.random() * 720 - 360}deg`);
    piece.style.setProperty('--d', `${0.9 + Math.random() * 0.8}s`);
    piece.style.background = colors[i % colors.length];
    wrap.append(piece);
  }
  document.body.append(wrap);
  setTimeout(() => wrap.remove(), 2000);
}
