// SPDX-License-Identifier: GPL-3.0-only
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

test('all three Android backup paths exclude the WebView profile and Problems', () => {
  const read = name => readFileSync('src-tauri/gen/android/app/src/main/' + name + '.xml', 'utf8');
  const manifest = read('AndroidManifest');
  assert.match(manifest, /android:fullBackupContent="@xml\/backup_rules"/);
  assert.match(manifest, /android:dataExtractionRules="@xml\/data_extraction_rules"/);
  for (const tag of ['full-backup-content', 'cloud-backup', 'device-transfer']) {
    const xml = read(tag === 'full-backup-content' ? 'res/xml/backup_rules' : 'res/xml/data_extraction_rules');
    const body = xml.split('<' + tag + '>')[1].split('</' + tag + '>')[0];
    for (const path of ['app_webview', 'Problems']) {
      assert.ok(body.includes('<exclude domain="root" path="' + path + '" />'));
    }
  }
});
