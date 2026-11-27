#!/usr/bin/env node
/**
 * Applies Android security hardening right after `npx cap add android`:
 *   1. Copies android-hardening/proguard-rules.pro -> android/app/proguard-rules.pro
 *   2. Enables R8 minifyEnabled & shrinkResources on release builds in android/app/build.gradle
 *   3. Sets android:allowBackup="false" in AndroidManifest.xml
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const androidDir = join(root, 'android');

if (!existsSync(androidDir)) {
  console.log('android/ directory not found — skipping Android security patch.');
  process.exit(0);
}

// 1. Copy ProGuard / R8 rules
const srcPro = join(root, 'android-hardening', 'proguard-rules.pro');
const dstPro = join(androidDir, 'app', 'proguard-rules.pro');
copyFileSync(srcPro, dstPro);
console.log('Applied proguard-rules.pro');

// 2. Patch android/app/build.gradle to enable R8 obfuscation & resource shrinking in release builds
const gradlePath = join(androidDir, 'app', 'build.gradle');
if (existsSync(gradlePath)) {
  let gradle = readFileSync(gradlePath, 'utf8');
  if (/minifyEnabled\s+false/.test(gradle)) {
    gradle = gradle.replace(/minifyEnabled\s+false/, 'minifyEnabled true\n            shrinkResources true');
    writeFileSync(gradlePath, gradle);
    console.log('Enabled R8 minifyEnabled & shrinkResources in android/app/build.gradle');
  } else {
    console.log('android/app/build.gradle already configured for R8.');
  }
}

// 3. Enforce android:allowBackup="false" and android:usesCleartextTraffic="false" in AndroidManifest.xml
const manifestPath = join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
if (existsSync(manifestPath)) {
  let xml = readFileSync(manifestPath, 'utf8');
  let changed = false;
  if (/android:allowBackup="true"/.test(xml)) {
    xml = xml.replace(/android:allowBackup="true"/, 'android:allowBackup="false"');
    changed = true;
  } else if (!/android:allowBackup=/.test(xml)) {
    xml = xml.replace(/<application\b/, '<application android:allowBackup="false"');
    changed = true;
  }
  if (/android:usesCleartextTraffic="true"/.test(xml)) {
    xml = xml.replace(/android:usesCleartextTraffic="true"/, 'android:usesCleartextTraffic="false"');
    changed = true;
  } else if (!/android:usesCleartextTraffic=/.test(xml)) {
    xml = xml.replace(/<application\b/, '<application android:usesCleartextTraffic="false"');
    changed = true;
  }
  if (changed) {
    writeFileSync(manifestPath, xml);
    console.log('Hardened AndroidManifest.xml (allowBackup=false, usesCleartextTraffic=false)');
  }
}
