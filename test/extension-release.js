// Decides what a release tag's publish job does with the extension, for
// .github/workflows/extension.yml. For the tag D1a.M.N:
// - extension version M.N.x: publish it, the release's own version;
// - M.n.x with n older than N: skip it, as the extension didn't change in this
//   release, and the Marketplace already has that version;
// - anything else, a newer version or another major: fail. A new major release
//   (D1a.3.0) can't keep the extension of the last one: the extension's major
//   is the development system's, so the release must raise it.
// usage: node test/extension-release.js TAG VERSION
//   prints publish or skip; exits 1, saying why, when VERSION doesn't fit TAG.
// usage: node test/extension-release.js --test
//   checks the cases below.

function decide(tag, version) {
  const t = /^D1a\.(\d+)\.(\d+)$/.exec(tag);
  const v = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!t) throw new Error(`${tag} isn't a release tag such as D1a.2.1`);
  if (!v) throw new Error(`extension version ${version} isn't a version such as 2.1.0`);
  const [major, minor] = [Number(t[1]), Number(t[2])];
  const [vMajor, vMinor] = [Number(v[1]), Number(v[2])];
  if (vMajor === major && vMinor === minor) return 'publish';
  if (vMajor === major && vMinor < minor) return 'skip';
  throw new Error(`extension version ${version} doesn't match tag ${tag} (expected ${major}.${minor}.x, or an older ${major}.x that didn't change)`);
}

const cases = [
  ['D1a.2.1', '2.1.0', 'publish'],
  ['D1a.2.0', '2.0.5', 'publish'],
  ['D1a.2.2', '2.2.1', 'publish'],
  ['D1a.2.2', '2.1.0', 'skip'],
  ['D1a.2.10', '2.9.3', 'skip'],
  ['D1a.2.2', '2.3.0', 'fail'],
  ['D1a.3.0', '2.1.0', 'fail'],
  ['D1a.2.2', '3.0.0', 'fail'],
  ['D1a.2.2', '2.1.0-beta.1', 'fail'],
  ['D1a.2.2-rc.1', '2.1.0', 'fail'],
];

if (process.argv[2] === '--test') {
  let failed = false;
  for (const [tag, version, want] of cases) {
    let got;
    try {
      got = decide(tag, version);
    } catch {
      got = 'fail';
    }
    const ok = got === want;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${tag} ${version} -> ${got}${ok ? '' : `, expected ${want}`}`);
    failed ||= !ok;
  }
  process.exit(failed ? 1 : 0);
}

const [tag, version] = process.argv.slice(2);
if (!tag || !version) {
  console.error('usage: node test/extension-release.js TAG VERSION');
  process.exit(2);
}
try {
  console.log(decide(tag, version));
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
