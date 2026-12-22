// A localStorage stand-in that can also run out of space.
export function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    full: false,
    getItem: k => (data.has(k) ? data.get(k) : null),
    setItem(k, v) { if (this.full) throw new Error('QuotaExceededError'); data.set(k, String(v)); },
    removeItem: k => data.delete(k),
    data
  };
}
