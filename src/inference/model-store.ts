// Downloads model files, keeping them in the Cache API so later loads (and
// offline use) do not hit the network. Works in a worker or the main thread.

const CACHE_NAME = 'billetes-hn-models-v1';

/** Cache key includes the manifest version so a new model version is re-downloaded. */
function cacheKey(url: string, version: string): string {
  const u = new URL(url);
  u.searchParams.set('v', version);
  return u.toString();
}

export async function loadModelBytes(
  url: string,
  version: string,
  onProgress: (loaded: number, total: number) => void,
): Promise<{ bytes: Uint8Array; fromCache: boolean }> {
  const key = cacheKey(url, version);
  const cache = 'caches' in self ? await caches.open(CACHE_NAME) : null;

  const cached = await cache?.match(key);
  if (cached) return { bytes: new Uint8Array(await cached.arrayBuffer()), fromCache: true };

  const res = await fetch(url);
  if (!res.ok) throw new Error(`model download failed: HTTP ${res.status} ${url}`);
  const total = Number(res.headers.get('Content-Length') ?? 0);
  const bytes = await readWithProgress(res, total, onProgress);

  if (cache) {
    // Drop older versions of the same file, then store this one.
    for (const req of await cache.keys()) {
      if (req.url.split('?')[0] === url.split('?')[0]) await cache.delete(req);
    }
    await cache.put(key, new Response(bytes.slice(), { headers: { 'Content-Type': 'application/octet-stream' } }));
  }
  return { bytes, fromCache: false };
}

async function readWithProgress(
  res: Response,
  total: number,
  onProgress: (loaded: number, total: number) => void,
): Promise<Uint8Array> {
  if (!res.body) return new Uint8Array(await res.arrayBuffer());
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress(loaded, total);
  }
  const out = new Uint8Array(loaded);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}
