// Checks the image tags that .github/workflows/image.yml's metadata step gives
// for release tags, applying its type=match patterns as docker/metadata-action
// does (a JavaScript regular expression, capture group 1).
// usage: node test/ci-tags.js
const fs = require('fs');
const path = require('path');
const yml = fs.readFileSync(path.join(__dirname, '../.github/workflows/image.yml'), 'utf8');
const patterns = [...yml.matchAll(/type=match,pattern=([^,\n]+),group=1/g)].map((m) => new RegExp(m[1]));
const expected = {
  'D1a.2.0': ['2.0', '2'],
  'D1a.2.1': ['2.1', '2'],
  'D1a.2.0-rc.1': ['2.0-rc.1'],
  'D1a.10.3': ['10.3', '10'],
};
let failed = false;
for (const [tag, want] of Object.entries(expected)) {
  const got = patterns.map((p) => tag.match(p)).filter(Boolean).map((m) => m[1]);
  const ok = JSON.stringify(got.sort()) === JSON.stringify([...want].sort());
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${tag} -> ${got.join(', ') || '(no image tags)'}${ok ? '' : `, expected ${want.join(', ')}`}`);
  failed ||= !ok;
}
process.exit(failed ? 1 : 0);
