export async function getJson(url, init = {}, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { ...init, signal: AbortSignal.timeout(30000) });
      if (r.status === 429 || r.status >= 500) throw new Error(`${r.status} from ${url}`);
      if (!r.ok) throw Object.assign(new Error(`${r.status} ${await r.text()}`), { fatal: true });
      return r.status === 204 ? null : await r.json();
    } catch (e) {
      last = e;
      if (e.fatal) throw e;
      await new Promise((res) => setTimeout(res, 1000 * 2 ** i));
    }
  }
  throw last;
}
