import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {build} from 'esbuild';

const projectRoot = resolve(import.meta.dirname, '..');
const testFiles = [
  resolve(projectRoot, 'tests/regression/m4-final-corrections.test.ts'),
  resolve(projectRoot, 'tests/regression/milestone4.test.ts'),
  resolve(projectRoot, 'tests/regression/phase37-place-identifiers.test.ts'),
  resolve(projectRoot, 'tests/regression/phase37-itinerary-integrity.test.ts'),
  resolve(projectRoot, 'tests/regression/phase37-foundation-contracts.test.ts'),
  resolve(projectRoot, 'tests/regression/phase37-financial-integrity.test.ts'),
  resolve(projectRoot, 'tests/regression/phase37-final-batch.test.ts'),
  resolve(projectRoot, 'tests/regression/milestone2-backend-contracts.test.ts'),
  resolve(projectRoot, 'tests/regression/auth-integration.test.ts'),
  resolve(projectRoot, 'tests/regression/authenticated-collaboration.test.mjs'),
  resolve(projectRoot, 'tests/regression/milestone3-integrations.test.ts'),
  resolve(projectRoot, 'tests/regression/drive-disconnect-reconnect.test.ts'),
  resolve(projectRoot, 'tests/regression/drive-key-rotation.test.ts'),
  resolve(projectRoot, 'tests/regression/dynamic-explore.test.ts'),
  resolve(projectRoot, 'tests/regression/stage-d-restructuring.test.ts'),
  resolve(projectRoot, 'tests/regression/stage-e-deployment.test.ts'),
];
const outputDir = await mkdtemp(join(tmpdir(), 'aevyra-phase37-tests-'));

try {
  const outputFiles = [];
  for (const testFile of testFiles) {
    const outputFile = join(outputDir, `${testFile.split(/[\\/]/).pop().replace(/\.(ts|mjs)$/, '')}.mjs`);
    await build({
      entryPoints: [testFile],
      outfile: outputFile,
      bundle: true,
      format: 'esm',
      platform: 'node',
      // Bundle application dependencies into the temporary test artifact. This
      // keeps ESM resolution independent of the temp directory's parent path.
      sourcemap: false,
      loader: {
        '.jpg': 'dataurl',
        '.jpeg': 'dataurl',
        '.png': 'dataurl',
        '.svg': 'dataurl',
      },
    });
    outputFiles.push(outputFile);
  }

  const result = spawnSync(process.execPath, ['--test', ...outputFiles], {
    cwd: projectRoot,
    stdio: 'inherit',
    windowsHide: true,
  });
  process.exitCode = result.status ?? 1;
} finally {
  await rm(outputDir, {recursive: true, force: true});
}
