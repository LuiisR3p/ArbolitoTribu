import { createClient } from '@supabase/supabase-js';
import type { OrnamentType } from './scene/ornaments';

// Public (publishable) values: safe to ship in the browser.
const SUPABASE_URL = 'https://gxnhpuhyijybpfectzre.supabase.co';
const SUPABASE_KEY = 'sb_publishable_2AXl-U5rcOzt9MBhzNVlbw_q8sWe7YZ';

/** 25 de diciembre 00:00 en Colombia (UTC-5). The server enforces it; this is only a fallback. */
export const UNLOCK_AT_FALLBACK = '2026-12-25T00:00:00-05:00';

export interface NoteStub {
  id: string;
  ornament: OrnamentType;
  slot: number;
}
export interface Note extends NoteStub {
  author: string;
  message: string;
  created_at: string;
}
export interface TreeInfo {
  code: string;
  name: string;
  unlock_at: string;
  server_now: string;
  notes: NoteStub[];
}
export interface TreeListItem {
  code: string;
  name: string;
  notes: number;
}
export type LoginResult =
  | { ok: true; code: string; name: string; token: string }
  | { ok: false; error: 'arbol_no_existe' | 'nombre_no_existe' | 'bloqueado' | 'pin_incorrecto'; remaining?: number; locked_until?: string };
export type NotesResult = { locked: true; unlock_at: string } | { locked: false; notes: Note[] };

export interface Api {
  createTree(name: string, pin: string): Promise<{ code: string; name: string; token: string }>;
  getTree(code: string): Promise<TreeInfo | null>;
  listTrees(): Promise<TreeListItem[]>;
  addNote(code: string, author: string, message: string, ornament: OrnamentType): Promise<NoteStub>;
  ownerLogin(code: string, pin: string): Promise<LoginResult>;
  loginByName(name: string, pin: string): Promise<LoginResult>;
  isOwner(code: string, token: string): Promise<boolean>;
  getNotes(code: string, token: string): Promise<NotesResult>;
  hideNote(code: string, token: string, noteId: string): Promise<boolean>;
}

const ERRORS: Record<string, string> = {
  nombre_invalido: 'Escribe un nombre (máximo 40 letras).',
  nombre_ocupado: 'Ya existe un arbolito con ese nombre. Agrega tu apellido o tu apodo.',
  pin_invalido: 'El PIN debe tener 4 números.',
  arbol_no_existe: 'No encontramos ese arbolito. Revisa el código.',
  autor_invalido: 'Escribe tu nombre (máximo 40 letras).',
  mensaje_invalido: 'Escribe tu nota (máximo 600 letras).',
  arbol_lleno: 'Este arbolito ya está lleno de notas 🌲',
  no_autorizado: 'Tu sesión expiró. Entra otra vez con tu PIN.',
};

export class ApiError extends Error {}

function friendly(message: string): ApiError {
  const key = Object.keys(ERRORS).find((k) => message.includes(k));
  return new ApiError(key ? ERRORS[key] : 'Algo falló en el camino. Revisa tu conexión e intenta otra vez.');
}

function supabaseApi(): Api {
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
  async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw friendly(error.message);
    return data as T;
  }
  return {
    createTree: (name, pin) => rpc('arbolito_create_tree', { p_name: name, p_pin: pin }),
    getTree: (code) => rpc('arbolito_get_tree', { p_code: code }),
    listTrees: () => rpc('arbolito_list_trees', {}),
    addNote: (code, author, message, ornament) =>
      rpc('arbolito_add_note', { p_code: code, p_author: author, p_message: message, p_ornament: ornament }),
    ownerLogin: (code, pin) => rpc('arbolito_owner_login', { p_code: code, p_pin: pin }),
    loginByName: (name, pin) => rpc('arbolito_login_by_name', { p_name: name, p_pin: pin }),
    isOwner: (code, token) => rpc('arbolito_is_owner', { p_code: code, p_token: token }),
    getNotes: (code, token) => rpc('arbolito_get_notes', { p_code: code, p_token: token }),
    hideNote: (code, token, noteId) => rpc('arbolito_hide_note', { p_code: code, p_token: token, p_note_id: noteId }),
  };
}

/** Local in-browser fake backend, only for development (?mock in the URL, dev server only). */
function mockApi(unlocked: boolean): Api {
  type MockTree = { code: string; name: string; pin: string; tokens: string[]; notes: (Note & { hidden?: boolean })[] };
  const load = (): Record<string, MockTree> => JSON.parse(localStorage.getItem('mock:db') || '{}');
  const save = (db: Record<string, MockTree>) => localStorage.setItem('mock:db', JSON.stringify(db));
  const unlockAt = unlocked ? new Date(Date.now() - 60_000).toISOString() : UNLOCK_AT_FALLBACK;
  const wait = () => new Promise((r) => setTimeout(r, 250));
  const key = (n: string) => n.trim().replace(/\s+/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const rnd = (n: number) => Array.from({ length: n }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join('');
  return {
    async createTree(name, pin) {
      await wait();
      if (!/^\d{4}$/.test(pin)) throw friendly('pin_invalido');
      const db = load();
      if (Object.values(db).some((t) => key(t.name) === key(name))) throw friendly('nombre_ocupado');
      const code = rnd(6);
      const token = rnd(24);
      db[code] = { code, name: name.trim(), pin, tokens: [token], notes: [] };
      save(db);
      return { code, name: name.trim(), token };
    },
    async getTree(code) {
      await wait();
      const t = load()[code.toUpperCase()];
      if (!t) return null;
      return {
        code: t.code,
        name: t.name,
        unlock_at: unlockAt,
        server_now: new Date().toISOString(),
        notes: t.notes.filter((n) => !n.hidden).map(({ id, ornament, slot }) => ({ id, ornament, slot })),
      };
    },
    async listTrees() {
      await wait();
      return Object.values(load())
        .map((t) => ({ code: t.code, name: t.name, notes: t.notes.filter((n) => !n.hidden).length }))
        .sort((a, b) => key(a.name).localeCompare(key(b.name)));
    },
    async addNote(code, author, message, ornament) {
      await wait();
      const db = load();
      const t = db[code.toUpperCase()];
      if (!t) throw friendly('arbol_no_existe');
      const note = { id: crypto.randomUUID(), author, message, ornament, slot: t.notes.length, created_at: new Date().toISOString() };
      t.notes.push(note);
      save(db);
      return { id: note.id, ornament, slot: note.slot };
    },
    async ownerLogin(code, pin) {
      await wait();
      const db = load();
      const t = db[code.toUpperCase()];
      if (!t) return { ok: false, error: 'arbol_no_existe' };
      if (t.pin !== pin) return { ok: false, error: 'pin_incorrecto', remaining: 4 };
      const token = rnd(24);
      t.tokens.push(token);
      save(db);
      return { ok: true, code: t.code, name: t.name, token };
    },
    async loginByName(name, pin) {
      const t = Object.values(load()).find((x) => key(x.name) === key(name));
      if (!t) return { ok: false, error: 'nombre_no_existe' };
      return this.ownerLogin(t.code, pin);
    },
    async isOwner(code, token) {
      return !!load()[code.toUpperCase()]?.tokens.includes(token);
    },
    async getNotes(code, token) {
      await wait();
      const t = load()[code.toUpperCase()];
      if (!t || !t.tokens.includes(token)) throw friendly('no_autorizado');
      if (!unlocked) return { locked: true, unlock_at: unlockAt };
      return { locked: false, notes: t.notes.filter((n) => !n.hidden) };
    },
    async hideNote(code, token, noteId) {
      const db = load();
      const t = db[code.toUpperCase()];
      if (!t || !t.tokens.includes(token)) throw friendly('no_autorizado');
      const n = t.notes.find((x) => x.id === noteId);
      if (n) n.hidden = true;
      save(db);
      return !!n;
    },
  };
}

const params = new URLSearchParams(location.search);
export const api: Api =
  import.meta.env.DEV && params.has('mock') ? mockApi(params.has('unlocked')) : supabaseApi();
