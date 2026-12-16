import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LOCALES = path.join(path.dirname(import.meta.url ? fileURLToPath(import.meta.url) : process.execPath), '..', 'locales');
const CODE = /^[a-z]{2}(?:-[a-z0-9]{2,8})?$/;

/** English is the built-in catalog. Another locale replaces values; it does not add keys. */
export function text(locale = 'en') {
  const code = String(locale || 'en').toLowerCase();
  if (!CODE.test(code)) throw new Error('--lang must be a language code such as en or en-us');
  const base = JSON.parse(fs.readFileSync(path.join(LOCALES, 'en.json'), 'utf8'));
  if (code === 'en') return base;
  const overlayPath = path.join(LOCALES, `${code}.json`);
  if (!fs.existsSync(overlayPath)) throw new Error(`No message catalog for ${code}. Copy packages/cli/locales/en.json and translate the values.`);
  const overlay = JSON.parse(fs.readFileSync(overlayPath, 'utf8'));
  if (!overlay || typeof overlay !== 'object' || Array.isArray(overlay)) throw new Error('A message catalog must be a JSON object');
  const out = { ...base };
  for (const [key, value] of Object.entries(overlay)) {
    if (!(key in base) || typeof value !== 'string' || !value || value.length > 500 || value.includes('\0')) throw new Error(`Invalid message ${key}`);
    out[key] = value;
  }
  return out;
}
