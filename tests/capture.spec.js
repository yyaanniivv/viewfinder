import { test, expect } from '@playwright/test';

test.describe('Capture on long press', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.goto('https://localhost:5174/');
    await page.waitForSelector('#camera-toggle-btn', { state: 'visible', timeout: 10000 });
  });

  test('radial progress ring forms around the button while holding', async ({ page }) => {
    const btn = page.locator('#camera-toggle-btn');
    await btn.dispatchEvent('pointerdown', { button: 0 });
    await page.waitForTimeout(300);

    const progress = await btn.evaluate(b => {
      const circle = b.querySelector('.capture-ring-path');
      const s = circle ? getComputedStyle(circle) : null;
      return s ? parseFloat(s.strokeDasharray) - parseFloat(s.strokeDashoffset) : -1;
    });
    expect(progress).toBeGreaterThan(0);

    const opacity = await btn.evaluate(b => {
      const ring = b.querySelector('.capture-ring');
      return ring ? getComputedStyle(ring).opacity : '';
    });
    expect(opacity).toBe('1');

    // Release before the circle completes — capture is cancelled, ring resets
    await btn.dispatchEvent('pointerup', { button: 0 });
    await page.waitForTimeout(300);

    const resetProgress = await btn.evaluate(b => {
      const circle = b.querySelector('.capture-ring-path');
      const s = circle ? getComputedStyle(circle) : null;
      return s ? parseFloat(s.strokeDasharray) - parseFloat(s.strokeDashoffset) : -1;
    });
    expect(resetProgress).toBe(0);
  });

  test('completing the long press works without the camera on', async ({
    page,
  }) => {
    const btn = page.locator('#camera-toggle-btn');
    await btn.dispatchEvent('pointerdown', { button: 0 });
    await page.waitForTimeout(2600);
    await btn.dispatchEvent('pointerup', { button: 0 });

    // No error toast: capture does not require the camera
    await expect(page.getByText('Turn on the camera to capture the view')).toBeHidden();

    // The long-press capture consumed the click: camera stays off
    await expect(btn.locator('.camera-icon-off')).toBeVisible();
    await expect(btn.locator('.camera-icon-on')).toBeHidden();
  });

  test('a short tap does not trigger capture', async ({ page }) => {
    const btn = page.locator('#camera-toggle-btn');
    await btn.dispatchEvent('pointerdown', { button: 0 });
    await page.waitForTimeout(150);
    await btn.dispatchEvent('pointerup', { button: 0 });
    await page.waitForTimeout(400);

    const progress = await btn.evaluate(b => {
      const ring = b.querySelector('.capture-ring');
      return ring ? parseFloat(ring.style.getPropertyValue('--capture-progress') || '0') : -1;
    });
    expect(progress).toBe(0);
  });

  test('dragging off the button while holding cancels the capture', async ({ page }) => {
    const btn = page.locator('#camera-toggle-btn');
    await btn.dispatchEvent('pointerdown', { button: 0 });
    await page.waitForTimeout(600);
    await btn.dispatchEvent('pointerleave', { button: 0 });
    await page.waitForTimeout(300);

    const progress = await btn.evaluate(b => {
      const ring = b.querySelector('.capture-ring');
      return ring ? parseFloat(ring.style.getPropertyValue('--capture-progress') || '0') : -1;
    });
    expect(progress).toBe(0);
  });
});
