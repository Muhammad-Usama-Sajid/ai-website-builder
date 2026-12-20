import path from 'node:path';
import { chromium } from 'playwright-core';
import { DATA, config } from '../server/util.js';

/** A dedicated Chrome profile for Squarespace work. Your everyday Chrome profile is never touched. */
export const PROFILE_DIR = path.join(DATA, 'chrome-profile');

/**
 * Open your installed Chrome with the saved Squarespace sign-in. The window is
 * always visible, so you can see and stop anything it does.
 */
export async function openSession() {
  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    channel: config.squarespace?.chromeChannel ?? 'chrome',
    headless: false,
    viewport: null,
    args: ['--start-maximized'],
  });
  const page = context.pages()[0] ?? (await context.newPage());
  return { context, page };
}

export function siteUrlFromArgs() {
  const raw = process.argv.slice(2).find((arg) => /^https?:\/\//i.test(arg));
  if (!raw) return null;
  const url = new URL(raw);
  return `${url.protocol}//${url.host}`;
}
