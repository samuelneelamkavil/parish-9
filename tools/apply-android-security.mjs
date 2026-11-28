#!/usr/bin/env node
/**
 * Applies Android security & compatibility configuration right after `npx cap add android`:
 *   1. Copies android-hardening/proguard-rules.pro -> android/app/proguard-rules.pro
 *   2. Sets targetSdkVersion = 35 in android/variables.gradle (broad OEM compatibility while keeping compileSdkVersion = 36)
 *   3. Enables R8 (release), v1+v2 APK signing, jniLibs legacy packaging, and bumps versionCode in android/app/build.gradle
 *   4. Enforces allowBackup="false", usesCleartextTraffic="false", and extractNativeLibs="true" in AndroidManifest.xml
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const androidDir = join(root, 'android');

if (!existsSync(androidDir)) {
  console.log('android/ directory not found — skipping Android security & compatibility patch.');
  process.exit(0);
}

// 1. Copy ProGuard / R8 rules
const srcPro = join(root, 'android-hardening', 'proguard-rules.pro');
const dstPro = join(androidDir, 'app', 'proguard-rules.pro');
copyFileSync(srcPro, dstPro);
console.log('Applied proguard-rules.pro');

// 2. Patch android/variables.gradle: set targetSdkVersion = 35 (Android 15) while keeping compileSdkVersion = 36 & minSdkVersion = 24
const varsPath = join(androidDir, 'variables.gradle');
if (existsSync(varsPath)) {
  let vars = readFileSync(varsPath, 'utf8');
  if (/targetSdkVersion\s*=\s*36/.test(vars)) {
    vars = vars.replace(/targetSdkVersion\s*=\s*36/, 'targetSdkVersion = 35');
    writeFileSync(varsPath, vars);
    console.log('Set targetSdkVersion = 35 in android/variables.gradle');
  }
}

// 3. Patch android/app/build.gradle: R8 release obfuscation, versionCode 2, v1+v2 signing, and jniLibs packaging
const gradlePath = join(androidDir, 'app', 'build.gradle');
if (existsSync(gradlePath)) {
  let gradle = readFileSync(gradlePath, 'utf8');
  let modified = false;

  if (/versionCode\s+1\b/.test(gradle)) {
    gradle = gradle.replace(/versionCode\s+1\b/, 'versionCode 2');
    gradle = gradle.replace(/versionName\s+"1\.0"/, 'versionName "1.1"');
    modified = true;
  }

  if (/minifyEnabled\s+false/.test(gradle)) {
    gradle = gradle.replace(/minifyEnabled\s+false/, 'minifyEnabled true\n            shrinkResources true');
    modified = true;
  }

  if (!/v1SigningEnabled/.test(gradle)) {
    const compatBlock = `
    signingConfigs {
        debug {
            v1SigningEnabled true
            v2SigningEnabled true
        }
    }
    packagingOptions {
        jniLibs {
            useLegacyPackaging true
        }
    }
`;
    gradle = gradle.replace(/android\s*\{/, 'android {' + compatBlock);
    modified = true;
  }

  if (modified) {
    writeFileSync(gradlePath, gradle);
    console.log('Updated android/app/build.gradle (versionCode 2, v1+v2 signing, jniLibs packaging, R8)');
  }
}

// 4. Patch AndroidManifest.xml: allowBackup="false", usesCleartextTraffic="false", extractNativeLibs="true"
const manifestPath = join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
if (existsSync(manifestPath)) {
  let xml = readFileSync(manifestPath, 'utf8');
  let changed = false;

  const setAppAttr = (attr, val) => {
    const reAny = new RegExp(`android:${attr}="[^"]*"`);
    if (reAny.test(xml)) {
      const next = xml.replace(reAny, `android:${attr}="${val}"`);
      if (next !== xml) { xml = next; changed = true; }
    } else {
      xml = xml.replace(/<application\b/, `<application android:${attr}="${val}"`);
      changed = true;
    }
  };

  setAppAttr('allowBackup', 'false');
  setAppAttr('usesCleartextTraffic', 'false');
  setAppAttr('extractNativeLibs', 'true');

  if (changed) {
    writeFileSync(manifestPath, xml);
    console.log('Hardened AndroidManifest.xml (allowBackup=false, usesCleartextTraffic=false, extractNativeLibs=true)');
  }
}
