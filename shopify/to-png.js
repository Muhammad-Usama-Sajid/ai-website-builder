// Converts a picture (WebP from ChatGPT, JPG...) to PNG through headless Chrome's canvas, keeping
// transparency, optionally fitted onto a fixed canvas (e.g. 880x1100 like the Avanti hanger rail).
// Also reports how transparent the edges are, to check a "transparent background" really is.
//   node shopify/to-png.js <in> <out.png> [880x1100]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

export async function toPng(input, output, { size = null } = {}) {
  const ext = path.extname(input).slice(1).toLowerCase();
  // The type comes from the file itself (store files can be JPEGs named .png).
  const bytes = fs.readFileSync(input).subarray(0, 12);
  const head = bytes.toString('latin1');
  const mime = head.includes('WEBP') ? 'image/webp' : head.includes('PNG') ? 'image/png' : (bytes[0] === 0xff && bytes[1] === 0xd8) ? 'image/jpeg' : ext === 'png' ? 'image/png' : 'image/jpeg';
  const data = `data:${mime};base64,${fs.readFileSync(input).toString('base64')}`;
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage();
    const r = await page.evaluate(async ([src, sz]) => {
      const img = new Image(); img.src = src; await img.decode();
      const [W, H] = sz ?? [img.naturalWidth, img.naturalHeight];
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d');
      // Fit inside, centred (no crop, no stretch).
      const k = Math.min(W / img.naturalWidth, H / img.naturalHeight);
      const w = img.naturalWidth * k; const h = img.naturalHeight * k;
      g.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
      const px = g.getImageData(0, 0, W, H).data;
      let edge = 0; let clear = 0;
      for (let x = 0; x < W; x += 4) for (const y of [0, H - 1]) { edge++; if (px[(y * W + x) * 4 + 3] < 16) clear++; }
      for (let y = 0; y < H; y += 4) for (const x of [0, W - 1]) { edge++; if (px[(y * W + x) * 4 + 3] < 16) clear++; }
      return { url: c.toDataURL('image/png'), from: [img.naturalWidth, img.naturalHeight], size: [W, H], transparentEdges: Math.round((clear / edge) * 100) };
    }, [data, size]);
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, Buffer.from(r.url.split(',')[1], 'base64'));
    return { output, from: r.from, size: r.size, transparentEdges: r.transparentEdges };
  } finally { await browser.close(); }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'to-png.js') {
  const [input, output, size] = process.argv.slice(2);
  toPng(input, output, { size: size ? size.split('x').map(Number) : null })
    .then((r) => console.log(JSON.stringify(r)))
    .catch((e) => { console.error('to-png stopped:', e.message); process.exitCode = 1; });
}
