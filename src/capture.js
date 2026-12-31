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
const HOLD_DURATION = 2500; // ms

export function initCapture(deps = {}) {
  const {
    cameraToggleBtn,
    video,
    overlay,
    debug = () => {},
    showError,
  } = deps;

  let raf = null;
  let holdStart = 0;
  let capturing = false;
  let justCaptured = false;

  // Radial progress ring that forms around the shutter button while holding
  const ringSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  ringSvg.setAttribute('class', 'capture-ring');
  ringSvg.setAttribute('aria-hidden', 'true');
  ringSvg.innerHTML =
    '<circle class="capture-ring-path" cx="50%" cy="50%" r="38" stroke-width="7" fill="none"/>';
  const ringCircle = ringSvg.querySelector('.capture-ring-path');
  // Circumference = 2 * PI * r(38) ≈ 239. Start fully hidden (offset = dasharray).
  ringCircle.setAttribute('stroke-dasharray', '239');
  ringCircle.setAttribute('stroke-dashoffset', '239');
  cameraToggleBtn?.appendChild(ringSvg);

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
   * Creates a hidden anchor, clicks it to trigger the download, then revokes
   * the blob URL once the browser has picked it up.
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
    ringCircle.style.strokeDashoffset = '239';
    ringSvg.style.opacity = '0';
  }

  /**
   * Composite the current video frame and the overlay canvas into a PNG
   * and download it in the background (no prompt).
   */
  async function captureScreenshot() {
    if (capturing) return;
    capturing = true;

    justCaptured = true;
    setTimeout(() => { justCaptured = false; }, 300); // suppress the ensuing click toggle

    flashViewport();

    try {
      const viewport = document.getElementById('camera-viewport');
      const w = viewport?.clientWidth || 0;
      const h = viewport?.clientHeight || 0;

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');

      // Composite whatever is visible: the camera frame (if on) plus the
      // horizon/marker overlay on top. Works even with the camera off.
      if (video && video.videoWidth > 0) {
        ctx.drawImage(video, 0, 0, w, h);
      }
      if (overlay) ctx.drawImage(overlay, 0, 0, w, h);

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
    ringSvg.style.opacity = '1';
    holdStart = performance.now();
    (function animate(now) {
      if (!holdStart) return;
      const p = Math.min(100, ((now - holdStart) / HOLD_DURATION) * 100);
      // 2 * PI * r(38) ≈ 239: full dash hidden at offset 239, fully drawn at 0
      ringCircle.style.strokeDashoffset = String(239 * (1 - p / 100));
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
      ringSvg.remove();
    },
    /** True once after a capture fired, to let the click handler skip the toggle */
    wasJustCaptured() {
      const v = justCaptured;
      justCaptured = false;
      return v;
    },
  };
}
