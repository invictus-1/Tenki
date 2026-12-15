// SPDX-License-Identifier: GPL-3.0-only
// Offline source checks. Exercise the Android package installer separately on a test phone.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const root = 'src-tauri/gen/android/app/';
const source = readFileSync(root + 'src/main/java/app/tenki/weather/Updater.kt', 'utf8');

test('the phone clears the old result and ties the release to one download', () => {
  assert.match(source, /fun check\(\)[\s\S]*?found = null\s+thread \{/);
  assert.ok(source.includes('url == "$downloads$label/$name"'));
  assert.match(source, /if \(debug\) field = v/);
  assert.match(source, /if \(!releasePage\(url\)\) return/);
  assert.match(readFileSync(root + 'proguard-rules.pro', 'utf8'), /Updater \{\s*@android.webkit.JavascriptInterface <methods>/);
});

test('the APK must advance and the bytes copied to the session must match', () => {
  assert.ok(source.includes('theirs.longVersionCode > mine.longVersionCode'));
  assert.ok(source.includes('certs(theirs) != certs(mine)'));
  const commit = source.slice(source.indexOf('private fun commit('));
  assert.match(commit, /DigestInputStream[\s\S]+size != expected.size[\s\S]+!= expected.sha256[\s\S]+s\.commit\(/);
});
