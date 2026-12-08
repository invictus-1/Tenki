// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

// npm run android            → builds a debug APK for arm64 phones
// npm run android -- install → the same, then installs it on the phone connected over USB (adb)
// Fills in the build environment when it is not already set:
//  - ANDROID_HOME / NDK_HOME: the Android Studio SDK and its newest NDK
//  - JAVA_HOME: a JDK 21 or 17 (Gradle does not run on newer ones)
//  - CARGO_TARGET_DIR: an ASCII folder, because the NDK linker cannot open paths containing 天気
// Tauri links the built library into the Gradle project with a symbolic link, which Windows only allows in
// Developer Mode. When that fails, this script copies the library instead and runs Gradle itself.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const env = { ...process.env };
const local = env.LOCALAPPDATA ?? '';
env.ANDROID_HOME ??= join(local, 'Android', 'Sdk');
if (!env.NDK_HOME) {
  const ndk = join(env.ANDROID_HOME, 'ndk');
  const versions = existsSync(ndk) ? readdirSync(ndk).sort() : [];
  if (versions.length) env.NDK_HOME = join(ndk, versions[versions.length - 1]);
}
if (!env.JAVA_HOME) {
  const base = 'C:/Program Files/Eclipse Adoptium';
  const jdk = existsSync(base) ? readdirSync(base).filter((d) => /^jdk-(21|17)\./.test(d)).sort().pop() : undefined;
  env.JAVA_HOME = jdk ? join(base, jdk) : 'C:/Program Files/Android/Android Studio/jbr';
}
env.CARGO_TARGET_DIR ??= join(local, 'tenki-android-target');
for (const k of ['ANDROID_HOME', 'NDK_HOME', 'JAVA_HOME', 'CARGO_TARGET_DIR']) console.log(`${k}=${env[k]}`);

const run = (cmd, args, cwd = root) => spawnSync(cmd, args, { stdio: 'inherit', env, cwd, shell: true }).status ?? 1;
const install = process.argv.includes('install');
const android = join(root, 'src-tauri', 'gen', 'android');
const built = (kind) => join(android, 'app', 'build', 'outputs', 'apk', kind, 'debug', `app-${kind}-debug.apk`);
let apk = built('universal'); // Tauri's own build; Gradle run by hand below makes the arm64 one

let status = run('npx', ['tauri', 'android', 'build', '--debug', '--apk', '--target', 'aarch64']);
if (status !== 0) {
  const lib = join(env.CARGO_TARGET_DIR, 'aarch64-linux-android', 'debug', 'libtenki_lib.so');
  if (!existsSync(lib)) process.exit(status); // the Rust build itself failed
  console.log('\nLinking failed (Developer Mode is off); copying the library and running Gradle directly.');
  const jni = join(android, 'app', 'src', 'main', 'jniLibs', 'arm64-v8a');
  apk = built('arm64');
  mkdirSync(jni, { recursive: true });
  copyFileSync(lib, join(jni, 'libtenki_lib.so'));
  status = run(`"${join(android, 'gradlew.bat')}"`, ['assembleArm64Debug', '-x', 'rustBuildArm64Debug'], android);
}
if (status === 0) console.log(`\nAPK: ${apk}`);
if (status === 0 && install) status = run(`"${join(env.ANDROID_HOME, 'platform-tools', 'adb.exe')}"`, ['install', '-r', `"${apk}"`]);
process.exit(status);
