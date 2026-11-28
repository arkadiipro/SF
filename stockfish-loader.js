/*
 * Chess Inspector Stockfish loader.
 * Downloads the selected Stockfish.js browser build once and persists the
 * original JS/WASM files in Cache Storage for future visits.
 */
const params = new URL(self.location.href).searchParams;
const VERSION = params.get('version') || '19.0.1';
const FLAVOR = params.get('flavor') || 'lite-single';
const VERSION_TAG = VERSION.startsWith('17.1') ? '17.1' : VERSION.startsWith('18') ? '18' : '19';
const CACHE_NAME = 'chess-inspector-stockfish-v2';
const MIRRORS = [
  `https://unpkg.com/stockfish@${VERSION}/bin/`,
  `https://cdn.jsdelivr.net/npm/stockfish@${VERSION}/bin/`,
  `https://fastly.jsdelivr.net/npm/stockfish@${VERSION}/bin/`,
  `https://gcore.jsdelivr.net/npm/stockfish@${VERSION}/bin/`
];
const isAsm = FLAVOR === 'asm';
const suffix = FLAVOR === 'single' ? 'single' : FLAVOR;
const JS_FILE = `stockfish-${VERSION_TAG}-${suffix}.js`;
const WASM_FILE = isAsm ? null : `stockfish-${VERSION_TAG}-${suffix}.wasm`;
function progress(message) { postMessage(`engine-progress: ${message}`); }
function cacheKey(file) { return new URL(`./__engine_cache__/${VERSION}/${FLAVOR}/${file}`, self.location.href).href; }

async function readCachedOrDownload(file) {
  const key = cacheKey(file);
  let cache = null;
  try {
    cache = await caches.open(CACHE_NAME);
    const saved = await cache.match(key);
    if (saved) { progress(`Використовую кеш: ${file}`); return saved; }
  } catch (_) { /* continue without persistent cache */ }
  const failures = [];
  for (let i = 0; i < MIRRORS.length; i++) {
    const url = new URL(file, MIRRORS[i]).href;
    try {
      progress(`Завантаження ${file} · сервер ${i + 1}/${MIRRORS.length}`);
      const response = await fetch(url, { mode: 'cors', cache: 'no-cache' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      if (cache) {
        try { await cache.put(key, response.clone()); }
        catch (_) { progress('Не вистачає місця для кешу — запускаю без збереження.'); }
      }
      return response;
    } catch (error) { failures.push(`${url}: ${error.message || error}`); }
  }
  throw new Error(`Не вдалося отримати ${file}. ${failures.join(' | ')}`);
}

(async () => {
  try {
    if (!['lite-single', 'single', 'asm'].includes(FLAVOR)) throw new Error(`Невідомий тип Stockfish: ${FLAVOR}`);
    const jsResponse = await readCachedOrDownload(JS_FILE);
    const jsBlob = await jsResponse.blob();
    const jsUrl = URL.createObjectURL(new Blob([jsBlob], { type: 'text/javascript' }));
    let wasmBytes = null;
    if (WASM_FILE) {
      const wasmResponse = await readCachedOrDownload(WASM_FILE);
      wasmBytes = new Uint8Array(await wasmResponse.arrayBuffer());
    }
    self.Module = {
      ...(wasmBytes ? { wasmBinary: wasmBytes } : {}),
      locateFile: (path) => {
        if (WASM_FILE && path.endsWith('.wasm')) return URL.createObjectURL(new Blob([wasmBytes], { type: 'application/wasm' }));
        return path;
      }
    };
    progress(`Запуск Stockfish ${VERSION} · ${FLAVOR}…`);
    importScripts(jsUrl);
    postMessage(`info string Stockfish ${VERSION} ${FLAVOR} завантажено`);
  } catch (error) { postMessage(`loader-error: ${error.message || error}`); }
})();
