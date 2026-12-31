/**
 * Capture on long press for Viewfinder
 *
 * Press and hold the camera (shutter) button. While holding, a radial
 * progress ring forms around the button — like hold-to-confirm controls
 * in games. When the ring completes (~1.5s), a screenshot of the view
 * (camera frame composited with the horizon/marker overlay) is captured
 * and downloaded automatically in the background as a PNG to share.
 *
 * A short tap still toggles the camera; dragging off the button cancels.
 */

// How long the button must be held before the capture fires
const HOLD_DURATION = 1500; // ms

export function initCapture(deps = {}) {
  const {
    cameraToggleBtn,
    video,
    overlay,
    debug = () => {},
    showError,
  } = deps;

  let holdStart = 0;
  let capturing = false;
  let justCaptured = false;
  let captureTimeout = null;

  // Circular progress ring wrapper. The wrapper is circular with overflow:
  // hidden so the square conic-gradient border-image clips to a true circle.
  const ring = document.createElement('div');
  ring.className = 'capture-ring';
  ring.setAttribute('aria-hidden', 'true');

  const progress = document.createElement('div');
  progress.className = 'capture-ring-progress';
  ring.appendChild(progress);
  cameraToggleBtn?.appendChild(ring);

  /**
   * Brief white flash over the camera viewport when the capture fires
   */
  function flashViewport() {
    const viewport = document.getElementById('camera-viewport');
    const flash = document.createElement('div');
    flash.className = 'capture-flash';
    viewport?.appendChild(flash);
    setTimeout(() => flash.remove(), 250);
  }

  /**
   * Auto-download the captured PNG in the background (no prompt/toast).
   */
  function downloadCapture(url, name) {
    const dl = document.createElement('a');
    dl.style.display = 'none';
    dl.href = url;
    dl.download = name;
    document.body.appendChild(dl);
    dl.click();
    document.body.removeChild(dl);
    setTimeout(() => URL.revokeObjectURL(url), 100);
    debug('Capture downloaded: ' + name);
  }

  /** Reset all hold/capture UI state back to idle. */
  function resetUI() {
    if (captureTimeout) {
      clearTimeout(captureTimeout);
      captureTimeout = null;
    }
    holdStart = 0;
    capturing = false;
    cameraToggleBtn?.classList.remove('capture-holding');
    progress?.classList.remove('capture-animate');
    ring.style.opacity = '0';
  }

  /**
   * Draw a video into ctx covering the w×h canvas with object-fit: cover
   * semantics (scale up to cover, crop overflow) so the frame is never
   * stretched or squished regardless of aspect ratio.
   */
  function drawVideoCovered(ctx, video, w, h) {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh || !w || !h) return;

    const videoAspect = vw / vh;
    const canvasAspect = w / h;

    let dx = 0;
    let dy = 0;
    let dw = w;
    let dh = h;

    if (videoAspect > canvasAspect) {
      // Video is wider relative to its height: scale to height, crop width.
      const scale = h / vh;
      const scaledW = vw * scale;
      dx = (w - scaledW) / 2;
      dw = scaledW;
      dh = h;
    } else {
      // Video is taller relative to its width: scale to width, crop height.
      const scale = w / vw;
      const scaledH = vh * scale;
      dy = (h - scaledH) / 2;
      dw = w;
      dh = scaledH;
    }

    ctx.drawImage(video, 0, 0, vw, vh, dx, dy, dw, dh);
  }

  /**
   * Composite the current view into a PNG and download it in the background
   * (no prompt). Captures the camera frame (object-fit: cover, not squished)
   * plus the horizon/marker overlay — the whole viewport content.
   */
  async function captureScreenshot() {
    if (capturing) return;
    capturing = true;

    justCaptured = true;
    setTimeout(() => { justCaptured = false; }, 300); // suppress the ensuing click toggle

    const viewport = document.getElementById('camera-viewport');
    const w = viewport?.clientWidth || 0;
    const h = viewport?.clientHeight || 0;

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    // Composite the viewport contents: camera frame with cover semantics
    // (never stretched/squished) then the horizon/marker overlay on top.
    if (video && video.videoWidth > 0) {
      drawVideoCovered(ctx, video, w, h);
    }
    if (overlay) ctx.drawImage(overlay, 0, 0, w, h);

    // Visual flash feedback after drawing so it never appears in the screenshot
    flashViewport();

    try {
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      const url = URL.createObjectURL(blob);
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
      const name = `viewfinder-capture-${stamp}.png`;

      downloadCapture(url, name);
      debug('Capture downloaded: ' + name);
    } catch (err) {
      debug('Capture error: ' + err.message);
      showError?.('Failed to capture screenshot');
    } finally {
      capturing = false;
      resetUI(); // always return to idle, even on error
    }
  }

  /**
   * The hold completed: stop the hold, hide the ring, capture.
   */
  function completeHold() {
    if (capturing) return;
    holdStart = 0;
    cameraToggleBtn?.classList.remove('capture-holding');
    progress?.classList.remove('capture-animate');
    ring.style.opacity = '0';
    captureScreenshot();
  }

  function beginHold() {
    if (holdStart) return;
    cameraToggleBtn?.classList.add('capture-holding');
    progress?.classList.add('capture-animate');
    ring.style.opacity = '1';
    holdStart = performance.now();
    captureTimeout = setTimeout(() => {
      captureTimeout = null;
      holdStart = 0;
      cameraToggleBtn?.classList.remove('capture-holding');
      progress?.classList.remove('capture-animate');
      ring.style.opacity = '0';
      captureScreenshot();
    }, HOLD_DURATION);
  }

  function endHold() {
    if (!holdStart) return;
    if (captureTimeout) {
      clearTimeout(captureTimeout);
      captureTimeout = null;
    }
    // Only treat as a completed capture if the hold duration was reached;
    // otherwise it was a short tap — cancel silently.
    if (performance.now() - holdStart >= HOLD_DURATION) {
      completeHold();
    } else {
      resetUI();
    }
    holdStart = 0;
  }

  cameraToggleBtn?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    beginHold();
  }, { passive: false });

  ['pointerup', 'pointercancel', 'pointerleave'].forEach(name => {
    cameraToggleBtn?.addEventListener(name, endHold);
  });

  return {
    destroy() {
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(name => {
        cameraToggleBtn?.removeEventListener(name, endHold);
      });
      cameraToggleBtn?.removeEventListener('pointerdown', beginHold);
      resetUI();
      ring.remove();
    },
    /** True once after a capture fired, to let the click handler skip the toggle */
    wasJustCaptured() {
      const v = justCaptured;
      justCaptured = false;
      return v;
    },
  };
}
