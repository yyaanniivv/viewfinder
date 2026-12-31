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
    await page.waitForTimeout(500);

    // Ring should be visible and animating
    const held = await btn.evaluate(b => b.classList.contains('capture-holding'));
    const animating = await btn.evaluate(b => {
      const progress = b.querySelector('.capture-ring-progress');
      return progress ? progress.classList.contains('capture-animate') : false;
    });
    const opacity = await btn.evaluate(b => {
      const ring = b.querySelector('.capture-ring');
      return ring ? getComputedStyle(ring).opacity : '';
    });
    expect(held).toBe(true);
    expect(animating).toBe(true);
    expect(opacity).toBe('1');

    // Release before the circle completes — capture is cancelled, ring resets
    await btn.dispatchEvent('pointerup', { button: 0 });
    await page.waitForTimeout(300);

    const stillHeld = await btn.evaluate(b => b.classList.contains('capture-holding'));
    const stillAnimating = await btn.evaluate(b => {
      const progress = b.querySelector('.capture-ring-progress');
      return progress ? progress.classList.contains('capture-animate') : false;
    });
    expect(stillHeld).toBe(false);
    expect(stillAnimating).toBe(false);
  });

  test('completing the long press works without the camera on', async ({
    page,
  }) => {
    const btn = page.locator('#camera-toggle-btn');
    const box = await btn.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down({ button: 'left' });
    await page.waitForTimeout(1600);
    await page.mouse.up({ button: 'left' });

    // No error toast: capture does not require the camera
    await expect(page.getByText('Turn on the camera to capture the view')).toBeHidden();

    // The long-press capture consumed the click: camera stays off
    await expect(btn.locator('.camera-icon-off')).toBeVisible();
    await expect(btn.locator('.camera-icon-on')).toBeHidden();
  });

  test('a short tap does not trigger capture', async ({ page }) => {
    const btn = page.locator('#camera-toggle-btn');
    const box = await btn.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down({ button: 'left' });
    await page.waitForTimeout(150);
    await page.mouse.up({ button: 'left' });
    await page.waitForTimeout(400);

    const held = await btn.evaluate(b => b.classList.contains('capture-holding'));
    const animating = await btn.evaluate(b => {
      const progress = b.querySelector('.capture-ring-progress');
      return progress ? progress.classList.contains('capture-animate') : false;
    });
    expect(held).toBe(false);
    expect(animating).toBe(false);
  });

  test('dragging off the button while holding cancels the capture', async ({ page }) => {
    const btn = page.locator('#camera-toggle-btn');
    const box = await btn.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down({ button: 'left' });
    await page.waitForTimeout(600);
    await page.mouse.up({ button: 'left' });
    await page.waitForTimeout(300);

    const held = await btn.evaluate(b => b.classList.contains('capture-holding'));
    const animating = await btn.evaluate(b => {
      const progress = b.querySelector('.capture-ring-progress');
      return progress ? progress.classList.contains('capture-animate') : false;
    });
    expect(held).toBe(false);
    expect(animating).toBe(false);
  });
});
