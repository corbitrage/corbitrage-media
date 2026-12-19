// Isolated Scene 2 review render. Run from this directory after installing Playwright.
const { chromium } = require('playwright');
const fs = require('fs');

(async () => {
  const start = 7.6;
  const end = 17.4;
  const fps = 24;
  const frameCount = Math.ceil((end - start) * fps);
  const outDir = 'scene2-frames';
  fs.mkdirSync(outDir, { recursive: true });

  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 540, height: 960 },
    deviceScaleFactor: 2
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push('console: ' + message.text());
  });

  try {
    await page.goto('file://' + process.cwd() + '/scene.html');
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);

    for (let i = 0; i < frameCount; i++) {
      const t = start + i / fps;
      await page.evaluate(time => {
        render(time);
        // Keep only Scene 2; retain its original global-time animation and captions.
        ['s1', 's3', 's4'].forEach(id => {
          const scene = document.getElementById(id);
          scene.style.display = 'none';
          scene.setAttribute('opacity', '0');
        });
      }, t);
      await page.screenshot({
        path: outDir + '/f' + String(i).padStart(4, '0') + '.jpg',
        type: 'jpeg',
        quality: 92
      });
    }
  } finally {
    await browser.close();
  }

  fs.writeFileSync(outDir + '/browser-errors.txt', errors.join('\n'));
  console.log(JSON.stringify({
    scene: 2,
    startSeconds: start,
    endSeconds: end,
    fps,
    frames: frameCount,
    resolution: '1080x1920',
    audio: 'none',
    browserErrors: errors
  }, null, 2));
  if (errors.length) process.exitCode = 1;
})();

// Review render helper; FFmpeg is installed by the isolated workflow before encoding.
