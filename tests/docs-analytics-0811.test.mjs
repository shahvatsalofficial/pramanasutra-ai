/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('docs site consents before GTM and GA4 load', () => {
  const js = fs.readFileSync(path.join(root, 'scripts', 'docs-site.js'), 'utf8');
  assert.match(js, /ps-consent-v1/);
  assert.match(js, /GTM-P2LD5WSK/);
  assert.match(js, /G-CM12Z0ES8R/);
  assert.match(js, /loadAnalytics/);
  assert.match(js, /data-consent="accept"/);
  assert.match(js, /data-consent="deny"/);
  const gtmLoad = js.indexOf("gtm.js?id=");
  const acceptHandler = js.indexOf("data-consent=\"accept\"");
  assert.ok(gtmLoad > 0 && acceptHandler > 0);
  assert.match(js, /value === 'accepted'/);

  const css = fs.readFileSync(path.join(root, 'scripts', 'docs-site.css'), 'utf8');
  assert.match(css, /\.consent\{/);
  assert.match(css, /min-height:44px/);
  assert.match(css, /interpolate-size:allow-keywords/);
  assert.match(css, /max-width:480px/);

  const privacy = fs.readFileSync(path.join(root, 'PRIVACY.md'), 'utf8');
  assert.match(privacy, /GTM-P2LD5WSK/);
  assert.match(privacy, /G-CM12Z0ES8R/);
  assert.match(privacy, /After Accept/);

  const security = fs.readFileSync(path.join(root, 'documents', 'pramanasutra', '09-security-and-privacy.md'), 'utf8');
  assert.match(security, /Docs site analytics/);
  assert.match(security, /only after the visitor accepts/);

  const built = fs.readFileSync(path.join(root, 'docs', 'index.html'), 'utf8');
  assert.match(built, /ps-consent-v1/);
  assert.match(built, /GTM-P2LD5WSK/);
  assert.match(built, /G-CM12Z0ES8R/);
  assert.match(built, /data-cookie-settings/);
  assert.equal(built.includes('<script async src="https://www.googletagmanager.com/gtm.js'), false);

  const sw = fs.readFileSync(path.join(root, 'docs', 'sw.js'), 'utf8');
  assert.match(sw, /ps-docs-0811/);
  assert.match(sw, /url\.origin!==self\.location\.origin/);
});
