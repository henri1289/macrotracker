import { normalizeCode } from './logic.js';

let zxing;
function load() {
  zxing ??= import('../vendor/zxing/reader.js').then((m) => {
    m.prepareZXingModule({
      overrides: { locateFile: (f) => new URL(`../vendor/zxing/${f}`, import.meta.url).href },
    });
    return m;
  });
  zxing.catch(() => { zxing = undefined; });
  return zxing;
}

/** Leest een barcode uit ImageData. Geeft de genormaliseerde code of null. */
export async function decode(imageData) {
  const { readBarcodes } = await load();
  const found = await readBarcodes(imageData, {
    formats: ['EAN13', 'EAN8', 'UPCA'], tryHarder: true, maxNumberOfSymbols: 1,
  });
  return found.length ? normalizeCode(found[0].text) : null;
}

function grab(source, w, h, canvas) {
  const scale = Math.min(1, 1280 / Math.max(w, h));
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(source, 0, 0, canvas.width, canvas.height);
  return g.getImageData(0, 0, canvas.width, canvas.height);
}

export async function decodeFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return await decode(grab(img, img.naturalWidth, img.naturalHeight, document.createElement('canvas')));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Start de camera en roept onCode één keer op, na twee gelijke lezingen.
 * Geeft { stop, torch }; torch is null als het toestel geen lamp aanbiedt.
 */
export async function startCamera(video, onCode, onError, signal) {
  if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('Geen camera', 'NotFoundError');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
  });
  const stop = () => stream.getTracks().forEach((t) => t.stop());
  signal.addEventListener('abort', stop, { once: true });
  if (signal.aborted) { stop(); return { stop, torch: null }; }
  video.srcObject = stream;
  await video.play().catch(() => {});

  const canvas = document.createElement('canvas');
  let last = null;
  const tick = async () => {
    if (signal.aborted) return;
    try {
      if (video.videoWidth) {
        const code = await decode(grab(video, video.videoWidth, video.videoHeight, canvas));
        if (signal.aborted) return;
        if (code && code === last) { stop(); onCode(code); return; }
        if (code) last = code;
      }
    } catch (e) {
      stop();
      if (!signal.aborted) onError(e);
      return;
    }
    setTimeout(tick, 80);
  };
  tick();

  const track = stream.getVideoTracks()[0];
  const torch = track.getCapabilities?.().torch
    ? (on) => track.applyConstraints({ advanced: [{ torch: on }] })
    : null;
  return { stop, torch };
}
