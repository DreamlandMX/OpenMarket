/* 打安装包。小修的版本在里面写成 0.2.901，文件名和系统的软件列表里写 0.2.9.1 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sayVersion } from '../../packages/shared/src/updates.ts';

const here = dirname(fileURLToPath(import.meta.url)), shown = sayVersion(JSON.parse(readFileSync(join(here, 'package.json'), 'utf8')).version), cli = createRequire(import.meta.url).resolve('electron-builder/cli.js');
execFileSync(process.execPath, [cli, '--projectDir', here, '--publish', 'never', `-c.nsis.artifactName=OpenMarket-Setup-${shown}.\${ext}`, `-c.nsis.uninstallDisplayName=OpenMarket ${shown}`], { stdio: 'inherit' });
