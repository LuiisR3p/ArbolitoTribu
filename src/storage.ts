// Small wrappers around localStorage (device memory).

interface OwnedTree {
  token: string;
  name: string;
}

const OWNED = 'arbolito:owned';
const AUTHOR = 'arbolito:author';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode: ignore */
  }
}

export const storage = {
  owned(): Record<string, OwnedTree> {
    return read(OWNED, {});
  },
  ownedTree(code: string): OwnedTree | undefined {
    return this.owned()[code.toUpperCase()];
  },
  saveOwned(code: string, token: string, name: string) {
    const all = this.owned();
    all[code.toUpperCase()] = { token, name };
    write(OWNED, all);
  },
  forgetOwned(code: string) {
    const all = this.owned();
    delete all[code.toUpperCase()];
    write(OWNED, all);
  },
  author(): string {
    return read(AUTHOR, '');
  },
  saveAuthor(name: string) {
    write(AUTHOR, name);
  },
  wroteTo(): string[] {
    return read('arbolito:wrote', []);
  },
  markWrote(code: string) {
    const list = this.wroteTo();
    if (!list.includes(code.toUpperCase())) list.push(code.toUpperCase());
    write('arbolito:wrote', list);
  },
  opened(code: string): string[] {
    return read(`arbolito:opened:${code.toUpperCase()}`, []);
  },
  markOpened(code: string, id: string) {
    const list = this.opened(code);
    if (!list.includes(id)) list.push(id);
    write(`arbolito:opened:${code.toUpperCase()}`, list);
  },
};
