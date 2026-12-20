// EXPERIMENTAL. Fills a duplicated master template by replacing {{token}} text with a client's copy.
//
//   Dry run (changes nothing, only reports which tokens it can find):
//     npm run sqsp:fill -- <clientId> https://client-site.squarespace.com
//   Real run (types the copy into the editor):
//     npm run sqsp:fill -- <clientId> https://client-site.squarespace.com --write
//
// This has NOT yet been run against a real Squarespace editor. The way it finds the
// Edit and Save buttons and enters text blocks is a best guess, kept in selectors.json,
// that must be matched to your account with `npm run sqsp:probe` first. What has been
// checked is only the mechanics in fill.js (find a token, select it, type the copy,
// confirm it is gone), by `npm test` against a local imitation of an editor, not
// against Squarespace. It only handles plain text. Buttons, images, accordions and
// forms stay on the build sheet. Use it on a duplicate, never on the master template.
//
// This file is only the command line: it reads the client, opens Chrome and saves the
// report. The fill logic is in fill.js.
import path from 'node:path';
import { loadTemplate } from '../server/template.js';
import { CLIENTS, readJson, writeJson } from '../server/util.js';
import { fillSite } from './fill.js';
import { openSession, siteUrlFromArgs } from './session.js';

const args = process.argv.slice(2);
const write = args.includes('--write');
const clientId = args.find((arg) => /^[a-z0-9]{8,}$/.test(arg));
const job = clientId ? readJson(path.join(CLIENTS, clientId, 'job.json')) : null;
const spec = clientId ? readJson(path.join(CLIENTS, clientId, 'spec.json')) : null;
const site = siteUrlFromArgs() ?? (job?.build?.siteUrl ? new URL(job.build.siteUrl).origin : null);

if (!job || !spec || !site) {
  console.error('Usage: npm run sqsp:fill -- <clientId> https://client-site.squarespace.com [--write]');
  console.error(!clientId || !job ? 'Client not found. The id is the folder name in data/clients.' : !spec ? 'That client has no generated site yet.' : 'No site address given.');
  process.exit(1);
}

const tpl = loadTemplate(job.template);
const { context, page } = await openSession();
let report = null;
try {
  report = await fillSite({ page, site, tpl, pages: spec.pages, write });
} finally {
  if (report) {
    const reportFile = path.join(CLIENTS, job.id, 'fill-report.json');
    writeJson(reportFile, { client: job.brief.businessName, ...report });
    console.log(`\nReport: ${reportFile}`);
    if (report.stopped) console.log(`The run did not finish: ${report.stopped}.`);
    console.log('Buttons, images, the FAQ accordion and the form are not filled by this script. Use the build sheet for those.');
  }
  if (write && report) {
    console.log('The Chrome window stays open so you can check and save. Close it when you are finished.');
    await new Promise((resolve) => context.on('close', resolve));
  } else {
    await context.close();
  }
}
