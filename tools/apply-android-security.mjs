#!/usr/bin/env node
/**
 * Applies release-only R8/ProGuard hardening right after `npx cap add android`
 * without altering debug AndroidManifest.xml or Capacitor 8's verified default SDK/signing config.
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const androidDir = join(root, 'android');

if (!existsSync(androidDir)) {
  console.log('android/ directory not found — skipping Android release hardening.');
  process.exit(0);
}

// 1. Copy ProGuard / R8 rules (used only by release builds)
const srcPro = join(root, 'android-hardening', 'proguard-rules.pro');
const dstPro = join(androidDir, 'app', 'proguard-rules.pro');
copyFileSync(srcPro, dstPro);
console.log('Applied proguard-rules.pro');

// 2. Enable R8 minifyEnabled & shrinkResources on release buildType only
const gradlePath = join(androidDir, 'app', 'build.gradle');
if (existsSync(gradlePath)) {
  let gradle = readFileSync(gradlePath, 'utf8');
  if (/minifyEnabled\s+false/.test(gradle)) {
    gradle = gradle.replace(/minifyEnabled\s+false/, 'minifyEnabled true\n            shrinkResources true');
    writeFileSync(gradlePath, gradle);
    console.log('Enabled R8 minifyEnabled & shrinkResources for release builds');
  }
}
