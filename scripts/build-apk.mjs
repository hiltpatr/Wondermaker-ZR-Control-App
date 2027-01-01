// Builds a release APK locally: generates android/ from app.json (expo prebuild), then runs Gradle.
// Needs JDK 17 and the Android SDK (ANDROID_HOME set). Usage: npm run build:apk [-- --clean]
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const win = process.platform === 'win32';
const run = (cmd, args, cwd = process.cwd()) => {
  console.log(`\n> ${cmd} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: win });
  if (r.status !== 0) {
    console.error(`\nFailed: ${cmd} ${args.join(' ')}`);
    process.exit(r.status ?? 1);
  }
};

const clean = process.argv.includes('--clean');
run('npx', ['expo', 'prebuild', '--platform', 'android', ...(clean ? ['--clean'] : [])]);
run(win ? 'gradlew.bat' : './gradlew', ['assembleRelease'], path.resolve('android'));

const apk = path.resolve('android/app/build/outputs/apk/release/app-release.apk');
console.log(existsSync(apk) ? `\nDone. APK: ${apk}\nInstall: adb install -r "${apk}"` : '\nBuild finished but the APK was not found where expected.');
