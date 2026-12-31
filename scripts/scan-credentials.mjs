import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import {fileURLToPath} from 'node:url';

const defaultProjectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const rootIndex = process.argv.indexOf('--root'); const projectRoot = rootIndex >= 0 && process.argv[rootIndex + 1] ? path.resolve(process.argv[rootIndex + 1]) : defaultProjectRoot;
const publicationRoots = [
  'frontend',
  'backend',
  'shared',
  'public',
'dist', 'scripts', 'tests', 'docs', 'supabase', 'migrations',
  'index.html',
  'vite.config.ts',
  'package.json',
];
const ignoredDirectoryNames = new Set(['.git', 'node_modules', '.vite', 'coverage']);
const sourceExtensions = new Set([
  '.css',
  '.html',
  '.js',
  '.json',
  '.md',
  '.mjs',
  '.sql',
  '.svg',
  '.ts',
  '.tsx',
  '.txt',
]);

const PUBLIC_SUPABASE_PUBLISHABLE_PREFIX = 'sb_publishable_'; const isPublicSupabasePublishableKey = (value) => value.startsWith(PUBLIC_SUPABASE_PUBLISHABLE_PREFIX) && value.length > PUBLIC_SUPABASE_PUBLISHABLE_PREFIX.length && /^[A-Za-z0-9_-]+$/.test(value.slice(PUBLIC_SUPABASE_PUBLISHABLE_PREFIX.length));
const findings = [];
let filesChecked = 0;
const filesToScan = [];

function isIgnoredFile(filePath) {
  const relative = path.relative(projectRoot, filePath);
  const normalized = relative.split(path.sep).join('/');
  const lower = normalized.toLowerCase();
  const baseName = path.posix.basename(lower);
  return (
    /(^|\/)\.env(?:\.|$)/i.test(normalized) ||
    lower === 'scripts/scan-credentials.mjs' ||
    lower === 'docs/stage_f2_map_implementation.md' ||
    /(^|\/)(?:backup|backups)(?:\/|$)/i.test(normalized) ||
    /(?:\.bak|\.backup|\.old|\.orig|~)$/i.test(baseName) ||
    /^docs\/(?:private|internal)(?:\/|$)/i.test(lower)
  );
}

function collectFiles(targetPath) {
  if (!fs.existsSync(targetPath)) return;
  const stats = fs.statSync(targetPath);
  if (stats.isFile()) {
    if (!isIgnoredFile(targetPath)) filesToScan.push(targetPath);
    return;
  }
  for (const entry of fs.readdirSync(targetPath, {withFileTypes: true})) {
    if (entry.isDirectory() && ignoredDirectoryNames.has(entry.name)) continue;
    const childPath = path.join(targetPath, entry.name);
    if (entry.isDirectory()) {
      collectFiles(childPath);
    } else if (!isIgnoredFile(childPath) && sourceExtensions.has(path.extname(entry.name).toLowerCase())) {
      filesToScan.push(childPath);
    }
  }
}

for (const relativeRoot of publicationRoots) {
  collectFiles(path.join(projectRoot, relativeRoot));
}

const rules = [
  {
    name: 'Google Maps key',
    pattern: /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  },
  {
    name: 'Private API token',
    pattern: /\b(?:sk-[A-Za-z0-9_-]{20,}|gsk_[A-Za-z0-9_-]{20,}|sb_secret_[A-Za-z0-9_-]{10,})\b/g,
  },
  {
    name: 'Private key block',
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
  },
  {
    name: 'Private environment assignment',
    pattern: /\b(?:SUPABASE_SERVICE_ROLE_KEY|GOOGLE_DRIVE_CLIENT_SECRET|GROQ_API_KEY|DRIVE_TOKEN_ENCRYPTION_KEY)\s*[:=]\s*['"][^'"]+['"]/g,
  },
];

for (const filePath of filesToScan) {
  const content = fs.readFileSync(filePath, 'utf8');
  const publicationContent = content.replace(/\bsb_publishable_[A-Za-z0-9_-]+\b/g, (value) =>
    isPublicSupabasePublishableKey(value) ? '' : value,
  );
  filesChecked += 1;
  for (const rule of rules) {
    rule.pattern.lastIndex = 0;
    if (rule.pattern.test(publicationContent)) {
      findings.push({file: path.relative(projectRoot, filePath), rule: rule.name});
    }
  }
}

const distPath = path.join(projectRoot, 'dist');
if (!fs.existsSync(distPath)) {
  findings.push({file: 'dist', rule: 'Production build output is missing'});
}

if (findings.length > 0) {
  console.error('Credential scan failed: ' + findings.length + ' finding(s).');
  for (const finding of findings) {
    // Never print credential values; report only the file and rule.
    console.error('- ' + finding.file + ': ' + finding.rule);
  }
  process.exitCode = 1;
} else {
  console.log(
    'Credential scan passed: ' +
      filesChecked +
      ' publication files checked; no private credentials or Google Maps keys found.',
  );
}
