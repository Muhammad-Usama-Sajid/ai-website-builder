// A FORM'S HOME (19 Dec 2026, Brightleaf Contact): the form seed took the template's form from the template /contact
// page; the build replaced /contact and Squarespace deleted the form (GET /api/rest/forms/<id> = 404), so the built
// Contact page showed an empty card. The old seed took a form from any sample page; now a form found only on a page
// the design builds is refused, and the form is made on the samples page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formHomeProblem, designPagesOf } from '../scripts/layout-shell.mjs';

const designPages = designPagesOf(['free-design-home.html', 'free-design-contact.html', 'free-contact-desktop.jpg', 'build-plan-contact.md']);

test('the design pages come from free-design-<page>.html only', () => {
  assert.deepEqual(designPages, ['home', 'contact']);
});

test('a template form on a page the build replaces is refused (the Brightleaf case)', () => {
  const p = formHomeProblem({ foundOn: 'contact', seed: 'zz-layout-samples', designPages, formId: '6b238a821207be3e61ab237b' });
  assert.match(p, /page the build replaces/);
  assert.match(p, /editor-add-block\.mjs zz-layout-samples/);
});

test('a form made on the samples page, or on a page the build keeps, is fine', () => {
  assert.equal(formHomeProblem({ foundOn: 'zz-layout-samples', seed: 'zz-layout-samples', designPages }), '');
  assert.equal(formHomeProblem({ foundOn: 'old-forms', seed: 'zz-layout-samples', designPages }), '');
});
