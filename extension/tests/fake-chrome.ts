// Faux `chrome.storage.local` en mémoire, suffisant pour tester les modules sans navigateur.
type Listener = (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void;

export function installFakeChrome(initial: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = { ...initial };
  const listeners: Listener[] = [];
  const notify = (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>) =>
    listeners.forEach((l) => l(changes, 'local'));

  const local = {
    async get(keys: string | string[]) {
      const list = Array.isArray(keys) ? keys : [keys];
      return Object.fromEntries(list.filter((k) => k in data).map((k) => [k, data[k]]));
    },
    async set(items: Record<string, unknown>) {
      const changes: Record<string, { oldValue?: unknown; newValue?: unknown }> = {};
      for (const [k, v] of Object.entries(items)) {
        changes[k] = { oldValue: data[k], newValue: v };
        data[k] = v;
      }
      notify(changes);
    },
    async remove(keys: string | string[]) {
      const list = Array.isArray(keys) ? keys : [keys];
      const changes: Record<string, { oldValue?: unknown; newValue?: unknown }> = {};
      for (const k of list) {
        if (k in data) changes[k] = { oldValue: data[k] };
        delete data[k];
      }
      notify(changes);
    },
  };

  (globalThis as any).chrome = {
    storage: { local, onChanged: { addListener: (l: Listener) => listeners.push(l) } },
  };
  return data;
}
