// Σαρωτής barcode: κάμερα (getUserMedia) + BarcodeDetector όπου υπάρχει, αλλιώς zxing-wasm (iPhone).
// Εναλλακτικά: φωτογραφία ή πληκτρολόγηση του αριθμού.
import { icon, validEan } from './util.js';

let zxingP = null;
function loadZxing() {
  if (zxingP) return zxingP;
  zxingP = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'vendor/zxing-reader.js';
    s.onload = () => {
      try {
        window.ZXingWASM.prepareZXingModule({
          overrides: { locateFile: (path, prefix) => (path.endsWith('.wasm') ? new URL('vendor/zxing_reader.wasm', location.href).href : prefix + path) },
          fireImmediately: true,
        });
        res(window.ZXingWASM);
      } catch (e) { rej(e); }
    };
    s.onerror = () => { zxingP = null; rej(new Error('zxing')); };
    document.head.appendChild(s);
  });
  return zxingP;
}
const ZX_OPTS = { formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'], tryHarder: true, maxNumberOfSymbols: 1 };

async function nativeDetector() {
  if (!('BarcodeDetector' in window)) return null;
  try {
    const fm = await window.BarcodeDetector.getSupportedFormats();
    if (!fm.includes('ean_13')) return null;
    return new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'].filter((f) => fm.includes(f)) });
  } catch { return null; }
}

export async function decodeImageFile(file) {
  const zx = await loadZxing();
  const r = await zx.readBarcodes(file, ZX_OPTS);
  const hit = r.find((x) => x.isValid && validEan(x.text));
  return hit ? hit.text : null;
}

// Ανοίγει τον σαρωτή σε πλήρη οθόνη· καλεί onCode(code) με τον πρώτο έγκυρο κωδικό
export function openScanner(onCode) {
  const el = document.createElement('div');
  el.className = 'scanner';
  el.innerHTML = `
    <video playsinline muted autoplay></video>
    <div class="frame" aria-hidden="true"></div>
    <div class="top">
      <button class="icon-btn" data-x aria-label="Κλείσιμο">${icon('close')}</button>
      <button class="icon-btn hide" data-torch aria-label="Φακός">${icon('torch')}</button>
    </div>
    <p class="hint">Βάλε το barcode μέσα στο πλαίσιο</p>
    <div class="bottom">
      <p class="msg hide" data-msg></p>
      <form class="manual" data-manual>
        <input class="input" id="scan-manual" inputmode="numeric" pattern="[0-9]*" autocomplete="off" placeholder="ή γράψε τον αριθμό">
        <button class="btn" type="submit">ΟΚ</button>
      </form>
      <div class="row">
        <label class="btn small">${icon('camera')}Φωτογραφία<input type="file" accept="image/*" capture="environment" hidden data-photo></label>
      </div>
    </div>`;
  document.body.appendChild(el);
  const video = el.querySelector('video');
  const msg = el.querySelector('[data-msg]');
  let stream = null, stopped = false, timer = null, track = null;
  const say = (t) => { msg.textContent = t; msg.classList.toggle('hide', !t); };

  const close = () => {
    stopped = true; clearTimeout(timer);
    if (stream) stream.getTracks().forEach((t) => t.stop());
    el.remove();
  };
  const done = (code) => {
    if (stopped) return;
    if (navigator.vibrate) navigator.vibrate(60);
    close(); onCode(code);
  };
  el.querySelector('[data-x]').onclick = close;
  el.querySelector('[data-manual]').onsubmit = (ev) => {
    ev.preventDefault();
    const v = el.querySelector('#scan-manual').value.replace(/\D/g, '');
    if (v.length >= 6) done(v); else say('Γράψε όλα τα ψηφία κάτω από τις μπάρες');
  };
  el.querySelector('[data-photo]').onchange = async (ev) => {
    const f = ev.target.files[0]; if (!f) return;
    say('Διαβάζω τη φωτογραφία…');
    try {
      const code = await decodeImageFile(f);
      if (code) done(code); else say('Δεν βρέθηκε barcode. Δοκίμασε πιο κοντά και με καλό φως.');
    } catch { say('Δεν μπόρεσα να διαβάσω τη φωτογραφία.'); }
  };

  (async () => {
    if (!navigator.mediaDevices?.getUserMedia) { say('Η κάμερα δεν είναι διαθέσιμη εδώ. Τράβηξε φωτογραφία ή γράψε τον αριθμό.'); return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    } catch {
      say('Δεν δόθηκε άδεια για την κάμερα. Άνοιξε τις ρυθμίσεις του κινητού ή τράβηξε φωτογραφία.');
      return;
    }
    if (stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
    video.srcObject = stream;
    try { await video.play(); } catch { /* iOS: ξεκινά με το autoplay */ }
    track = stream.getVideoTracks()[0];
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    if (caps.torch) {
      const tb = el.querySelector('[data-torch]'); let on = false; tb.classList.remove('hide');
      tb.onclick = () => { on = !on; track.applyConstraints({ advanced: [{ torch: on }] }).catch(() => {}); };
    }
    if (caps.focusMode && caps.focusMode.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});

    const native = await nativeDetector();
    let zx = null;
    if (!native) {
      try { zx = await loadZxing(); } catch { say('Δεν φόρτωσε ο αναγνώστης. Γράψε τον αριθμό.'); return; }
    }
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const tick = async () => {
      if (stopped) return;
      const vw = video.videoWidth, vh = video.videoHeight;
      if (vw && vh) {
        try {
          if (native) {
            const r = await native.detect(video);
            const hit = r.find((x) => validEan(x.rawValue));
            if (hit) return done(hit.rawValue);
          } else {
            // μόνο η κεντρική λωρίδα, σε λογικό μέγεθος για ταχύτητα
            const cw = vw * 0.86, ch = vh * 0.42, sx = (vw - cw) / 2, sy = (vh - ch) / 2;
            const scale = Math.min(1, 1100 / cw);
            canvas.width = Math.round(cw * scale); canvas.height = Math.round(ch * scale);
            ctx.drawImage(video, sx, sy, cw, ch, 0, 0, canvas.width, canvas.height);
            const r = await zx.readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), ZX_OPTS);
            const hit = r.find((x) => x.isValid && validEan(x.text));
            if (hit) return done(hit.text);
          }
        } catch { /* συνεχίζουμε */ }
      }
      timer = setTimeout(tick, native ? 120 : 90);
    };
    tick();
  })();
  return close;
}
