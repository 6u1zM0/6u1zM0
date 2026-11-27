// Polls a local JSON file. The callback only runs when the content changed.
// Failures are silent: the last good data simply stays on screen.
export function pollJson(path, everySeconds, onData) {
  let lastText = '';
  async function tick() {
    try {
      const res = await fetch(import.meta.env.BASE_URL + path, { cache: 'no-store' });
      const type = res.headers.get('content-type') || '';
      if (res.ok && type.includes('json')) {
        const text = await res.text();
        if (text !== lastText) {
          const data = JSON.parse(text);
          lastText = text;
          onData(data);
        }
      }
    } catch (err) {
      console.warn('[poll]', path, err.message);
    }
    setTimeout(tick, everySeconds * 1000);
  }
  tick();
}
