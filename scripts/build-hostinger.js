/**
 * Build a Hostinger deployment zip.
 *
 * Usage:
 *   node scripts/build-hostinger.js           → update package (NO database)
 *   node scripts/build-hostinger.js --fresh   → fresh-install package (WITH seeded database)
 *
 * The --fresh flag is only for brand-new server setups.
 * NEVER use --fresh when re-deploying to a server that already has live data —
 * it will overwrite your production database.
 */

const { execSync } = require('child_process');
const fs   = require('fs');
const path = require('path');

const isFresh = process.argv.includes('--fresh');
const root    = path.resolve(__dirname, '..');
const outName = isFresh ? 'chainiq-hostinger-fresh.zip' : 'chainiq-hostinger-update.zip';
const outPath = path.join(root, outName);

console.log(`\n╔══════════════════════════════════════════╗`);
console.log(`║  Chain-IQ Hostinger Build                ║`);
console.log(`║  Mode: ${isFresh ? 'FRESH INSTALL (includes DB)  ' : 'UPDATE      (no database)     '}║`);
console.log(`╚══════════════════════════════════════════╝\n`);

// ── 1. React build ──────────────────────────────────────────────────────────
console.log('[1/3] Building React frontend…');
execSync('npm run build', { cwd: root, stdio: 'inherit' });
console.log('      ✓ React build complete\n');

// ── 2. Assemble staging directory ──────────────────────────────────────────
console.log('[2/3] Creating deployment zip…');

const stageDir = path.join(root, '_deploy_stage');
if (fs.existsSync(stageDir)) fs.rmSync(stageDir, { recursive: true });
fs.mkdirSync(stageDir, { recursive: true });

// React build → zip root
copyDir(path.join(root, 'build'), stageDir);

// API folder — exclude live-data files
const apiDst = path.join(stageDir, 'api');
copyDir(path.join(root, 'api'), apiDst, [
  'storage/app.db',
  'storage/.jwt_secret',
  'storage/mail.log',
  'storage/uploads',
  'storage/cache',
  'storage/audit_exports',
]);

// Storage skeleton (PHP needs these dirs to be writable)
for (const d of ['storage', 'storage/uploads', 'storage/cache', 'storage/audit_exports']) {
  fs.mkdirSync(path.join(apiDst, d), { recursive: true });
}
// Keep files so empty dirs survive the zip
for (const f of [
  'storage/.keep',
  'storage/uploads/.keep',
  'storage/cache/.keep',
  'storage/audit_exports/.keep',
]) {
  fs.writeFileSync(path.join(apiDst, f), '');
}

// Fresh install: include seeded DB + JWT secret
if (isFresh) {
  const dbSrc = path.join(root, 'api/storage/app.db');
  const jwSrc = path.join(root, 'api/storage/.jwt_secret');
  if (fs.existsSync(dbSrc)) {
    fs.copyFileSync(dbSrc, path.join(apiDst, 'storage/app.db'));
    console.log('      ✓ Seeded database included (fresh install)');
  } else {
    console.warn('      ⚠ No seeded database found — server will create one on first boot');
  }
  if (fs.existsSync(jwSrc)) {
    fs.copyFileSync(jwSrc, path.join(apiDst, 'storage/.jwt_secret'));
  }
} else {
  console.log('      ✓ Database excluded — production database will NOT be overwritten');
}

// .htaccess + deployment guide
const htSrc    = path.join(root, 'hostinger-deploy', '.htaccess');
const guideSrc = path.join(root, 'hostinger-deploy', 'DEPLOYMENT_GUIDE.txt');
if (fs.existsSync(htSrc))    fs.copyFileSync(htSrc,    path.join(stageDir, '.htaccess'));
if (fs.existsSync(guideSrc)) fs.copyFileSync(guideSrc, path.join(stageDir, 'DEPLOYMENT_GUIDE.txt'));

// ── 3. Zip via Python (built-in, always available) ──────────────────────────
if (fs.existsSync(outPath)) fs.rmSync(outPath);

const pyScript = `
import zipfile, os, sys

stage = sys.argv[1]
out   = sys.argv[2]

with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as zf:
    for dirpath, dirnames, filenames in os.walk(stage):
        # include dot-files (e.g. .htaccess, .keep, .jwt_secret)
        for filename in filenames:
            filepath = os.path.join(dirpath, filename)
            arcname  = os.path.relpath(filepath, stage)
            zf.write(filepath, arcname)
print('ok')
`.trim();

const pyFile = path.join(root, '_build_zip.py');
fs.writeFileSync(pyFile, pyScript);
execSync(`python3 "${pyFile}" "${stageDir}" "${outPath}"`, { cwd: root, stdio: 'inherit' });
fs.rmSync(pyFile);
fs.rmSync(stageDir, { recursive: true });

const sizeKB = Math.round(fs.statSync(outPath).size / 1024);
console.log('      ✓ Zip created\n');
console.log('[3/3] Done\n');
console.log(`╔══════════════════════════════════════════╗`);
console.log(`║  Output: ${outName.padEnd(31)}║`);
console.log(`║  Size:   ${String(sizeKB + ' KB').padEnd(31)}║`);
if (!isFresh) {
  console.log(`║                                          ║`);
  console.log(`║  ⚠  Upload to Hostinger as usual.        ║`);
  console.log(`║     api/storage/app.db is NOT included   ║`);
  console.log(`║     so your live database is safe.       ║`);
}
console.log(`╚══════════════════════════════════════════╝\n`);

// ── Helpers ──────────────────────────────────────────────────────────────────
function copyDir(src, dst, excludeRelative = []) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src)) {
    const srcFull = path.join(src, entry);
    const dstFull = path.join(dst, entry);
    if (excludeRelative.includes(entry) ||
        excludeRelative.some(ex => ex.startsWith(entry + '/'))) continue;
    const stat = fs.statSync(srcFull);
    if (stat.isDirectory()) {
      const childExclude = excludeRelative
        .filter(ex => ex.startsWith(entry + '/'))
        .map(ex => ex.slice(entry.length + 1));
      copyDir(srcFull, dstFull, childExclude);
    } else {
      fs.copyFileSync(srcFull, dstFull);
    }
  }
}
