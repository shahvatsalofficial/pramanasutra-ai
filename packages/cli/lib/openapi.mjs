/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 *
 * Offline OpenAPI path and method diff. Not a full OAS parser. No network.
 */

const METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];

function pathsOf(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new Error('OpenAPI document must be a JSON object');
  const paths = doc.paths;
  if (paths === undefined) return {};
  if (!paths || typeof paths !== 'object' || Array.isArray(paths)) throw new Error('OpenAPI paths must be an object');
  return paths;
}

/** Count added, removed and changed path operations. A removed path or method is breaking. */
export function diffOpenapi(base, head) {
  const leftPaths = pathsOf(base);
  const rightPaths = pathsOf(head);
  const keys = new Set([...Object.keys(leftPaths), ...Object.keys(rightPaths)]);
  if (keys.size > 5000) throw new Error('OpenAPI paths exceed 5000');
  let added = 0;
  let removed = 0;
  let changed = 0;
  for (const key of keys) {
    if (typeof key !== 'string' || key.length < 1 || key.length > 500 || key.includes('\0')) throw new Error('OpenAPI path is invalid');
    const left = leftPaths[key];
    const right = rightPaths[key];
    if (!left && right) { added += 1; continue; }
    if (left && !right) { removed += 1; continue; }
    if (!left || !right || typeof left !== 'object' || typeof right !== 'object' || Array.isArray(left) || Array.isArray(right)) continue;
    for (const method of METHODS) {
      const hasLeft = !!left[method];
      const hasRight = !!right[method];
      if (hasLeft && !hasRight) removed += 1;
      else if (!hasLeft && hasRight) added += 1;
      else if (hasLeft && hasRight && JSON.stringify(left[method]) !== JSON.stringify(right[method])) changed += 1;
    }
  }
  return { added, removed, changed };
}
