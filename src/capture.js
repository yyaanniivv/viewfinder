/**
 * Capture on long press for Viewfinder
 *
 * Press and hold the camera (shutter) button. While holding, a radial
 * progress circle forms around the button — like the hold-to-confirm
 * controls in certain games. When the circle completes, a screenshot of
 * the camera view (video frame + horizon/marker overlay) is captured and
 * offered as a downloadable PNG so it can be shared later.
 *
 * A short tap still toggles the camera; dragging off the button cancels.
 */

// How long the button must be held before the capture fires
const HOLD_DURATION = 1000; // ms

export function initCapture(deps = {}) {
  const {
    cameraToggleBtn,
    video,
    overlay,
    isCameraEnabled,
    debug = () => {},
    showError,
  } = deps;

  let raf = null;
  let holdStart = 0;
  let capturing = false;
  let justCaptured = false;

  // Radial progress ring that sits around the shutter button while holding
  const ring = document.createElement('div');
  ring.className = 'capture-ring';
  ring.setAttribute('aria-hidden', 'true');
  ring.style.setProperty('--capture-progress', '0%');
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
   * Toast shown after a successful capture, with a download link.
   * Auto-removes after 8 seconds.
   */
  function showCaptureToast(url, name) {
    const toast = document.createElement('div');
    toast.className = 'info-toast capture-toast';
    toast.style.cssText =
      'top: 100px; left: 50%; transform: translateX(-50%); padding: 12px 24px; ' +
      'background: rgba(78, 205, 196, 0.9); color: white; border-radius: 8px; ' +
      'font-weight: 500; z-index: 60; animation: slideDown 0.3s ease-out; ' +
      'display: flex; flex-direction: column; align-items: center; gap: 8px;';
    toast.textContent = 'Screenshot captured';

    const dl = document.createElement('a');
    dl.textContent = 'Download screenshot';
    dl.href = url;
    dl.download = name;
    dl.style.cssText =
      'margin-top: 6px; padding: 8px 14px; font-size: 13px; ' +
      'border: 1px solid rgba(255,255,255,0.7); border-radius: 6px; ' +
      'color: white; text-decoration: none; backdrop-filter: blur(6px); ' +
      'display: inline-block;';
    dl.onclick = () => {
      toast.remove();
      setTimeout(() => URL.revokeObjectURL(url), 100);
    };
    toast.appendChild(dl);

    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 8000);
    return toast;
  }

  function stopAnimation() {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = null;
    }
  }

  function resetUI() {
    stopAnimation();
    holdStart = 0;
    capturing = false;
    cameraToggleBtn?.classList.remove('capture-holding');
    ring.style.setProperty('--capture-progress', '0%');
    ring.style.opacity = '0';
  }

  /**
   * Composite the current video frame and the overlay canvas into a PNG
   * and offer it as a download via a toast.
   */
  async function captureScreenshot() {
    if (capturing) return;
    capturing = true;

    justCaptured = true;
    setTimeout(() => { justCaptured = false; }, 300); // suppress the ensuing click toggle

    if (!isCameraEnabled || !isCameraEnabled()) {
      showError?.('Turn on the camera to capture the view');
      capturing = false;
      return;
    }
    if (!video || video.videoWidth === 0) {
      showError?.('Camera frame not ready yet');
      capturing = false;
      return;
    }

    flashViewport();

    try {
      const viewport = document.getElementById('camera-viewport');
      const w = viewport?.clientWidth || 0;
      const h = viewport?.clientHeight || 0;

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');

      // The camera frame fills the viewport (object-fit: cover)
      ctx.drawImage(video, 0, 0, w, h);
      // Composite the horizon/marker overlay on top
      if (overlay) ctx.drawImage(overlay, 0, 0, w, h);

      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      const url = URL.createObjectURL(blob);
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
      const name = `viewfinder-capture-${stamp}.png`;

      showCaptureToast(url, name);
      debug('Capture saved: ' + name);
    } catch (err) {
      debug('Capture error: ' + err.message);
      showError?.('Failed to capture screenshot');
    } finally {
      capturing = false;
    }
  }

  /**
   * The hold completed: stop the hold, hide the ring, capture.
   */
  function completeHold() {
    if (capturing) return;
    holdStart = 0;
    stopAnimation();
    resetUI();
    captureScreenshot();
  }

  function beginHold() {
    if (holdStart) return;
    cameraToggleBtn?.classList.add('capture-holding');
    ring.style.opacity = '1';
    holdStart = performance.now();
    (function animate(now) {
      if (!holdStart) return;
      const p = Math.min(100, ((now - holdStart) / HOLD_DURATION) * 100);
      ring.style.setProperty('--capture-progress', `${p}%`);
      if (p >= 100) {
        raf = null;
        holdStart = 0;
        cameraToggleBtn?.classList.remove('capture-holding');
        captureScreenshot();
        return;
      }
      raf = requestAnimationFrame(animate);
    })();
  }

  function endHold() {
    if (!holdStart) return;
    // Only treat as a completed capture if the circle finished;
    // otherwise it was a short tap — cancel silently.
    if (performance.now() - holdStart >= HOLD_DURATION) {
      completeHold();
    } else {
      resetUI();
    }
  }

  cameraToggleBtn?.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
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
