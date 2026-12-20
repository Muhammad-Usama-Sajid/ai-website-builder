// One-time sign-in. Run: npm run sqsp:login
// Opens Chrome on the Squarespace login page. You sign in yourself (including any
// CAPTCHA or two-step code), then close the window. The sign-in is remembered in
// data/chrome-profile for the probe and fill scripts.
import { openSession } from './session.js';

const { context, page } = await openSession();
await page.goto('https://login.squarespace.com/');
console.log('Sign in to Squarespace in the Chrome window that opened.');
console.log('When you can see your dashboard, close the window. Your sign-in is saved.');
await new Promise((resolve) => context.on('close', resolve));
console.log('Saved. You can now run: npm run sqsp:probe -- https://your-site.squarespace.com');
