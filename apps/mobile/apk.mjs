/* 打安卓的包：node apk.mjs 是测试用的，node apk.mjs release 是正式的（要先设好 OM_ANDROID_KEYS）。工具在哪里由 JAVA_HOME 和 ANDROID_HOME 决定 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const at = p => fileURLToPath(new URL(p, import.meta.url)), final = process.argv[2] === 'release', run = (cmd, args, cwd = '.') => execFileSync(cmd, args, { cwd: at(cwd), stdio: 'inherit', shell: process.platform === 'win32' });
if (final && !process.env.OM_ANDROID_KEYS) throw new Error('没有设 OM_ANDROID_KEYS，打不了正式的包');
run('npx', ['vite', 'build', '--mode', 'apk', '--logLevel', 'warn']); run('node', ['pack.mjs', 'dist-apk']); rmSync(at('android/app/src/main/assets/public'), { recursive: true, force: true }); run('npx', ['cap', 'sync', 'android']);
run(process.platform === 'win32' ? '.\\gradlew.bat' : './gradlew', [final ? 'assembleRelease' : 'assembleDebug', '--console=plain', '-q'], 'android');
const { version } = JSON.parse(readFileSync(at('package.json'), 'utf8')), name = `OpenMarket-Android-${version}${final ? '' : '-test'}.apk`, to = at(`release/${name}`);
mkdirSync(at('release'), { recursive: true }); copyFileSync(at(`android/app/build/outputs/apk/${final ? 'release/app-release' : 'debug/app-debug'}.apk`), to); console.log(`${to}\nSHA-256 ${createHash('sha256').update(readFileSync(to)).digest('hex')}`);
