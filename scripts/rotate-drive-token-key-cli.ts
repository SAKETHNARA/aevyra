import {runRotationCli} from './rotate-drive-token-key.ts';

runRotationCli().catch(() => {
  console.error('Drive token key rotation failed; no credential or token details were printed.');
  process.exitCode = 1;
});
