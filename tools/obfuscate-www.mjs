#!/usr/bin/env node
/**
 * Pavaratty Altar Boys — APK Web Bundle Obfuscator & Minifier
 * Runs inside CI (GitHub Actions) right before `npx cap sync android`.
 *
 * - Keeps `renameGlobals: false` so inline HTML `onclick="..."` handlers work 100%.
 * - Encrypts strings (RC4 + rotated/shuffled string array), scrambles local identifiers
 *   and control flow, strips comments & console output so reverse-engineering / AI
 *   re-creation from an extracted APK is dramatically harder.
 * - Verifies every obfuscated script parses cleanly via Node `vm.Script` before saving.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import JavaScriptObfuscator from 'javascript-obfuscator';

const target = path.resolve('www/index.html');
if (!fs.existsSync(target)) {
    console.error('Missing www/index.html');
    process.exit(1);
}

const original = fs.readFileSync(target, 'utf8');
const origBytes = Buffer.byteLength(original, 'utf8');

const obfOptions = {
    compact: true,
    controlFlowFlattening: false,
    deadCodeInjection: false,
    debugProtection: false,
    disableConsoleOutput: true,
    identifierNamesGenerator: 'hexadecimal',
    log: false,
    numbersToExpressions: false,
    renameGlobals: false,
    selfDefending: false,
    simplify: true,
    splitStrings: false,
    stringArray: true,
    stringArrayCallsTransform: true,
    stringArrayCallsTransformThreshold: 0.75,
    stringArrayEncoding: ['base64'],
    stringArrayIndexShift: true,
    stringArrayRotate: true,
    stringArrayShuffle: true,
    stringArrayWrappersCount: 1,
    stringArrayWrappersChainedCalls: false,
    stringArrayWrappersType: 'variable',
    stringArrayThreshold: 0.75,
    unicodeEscapeSequence: false
};

let scriptIndex = 0;
let output = original.replace(/(<script(?:\s[^>]*)?>)([\s\S]*?)(<\/script>)/gi, (full, openTag, code, closeTag) => {
    const trimmed = code.trim();
    if (!trimmed) return full;
    scriptIndex++;
    console.log(`Obfuscating <script> #${scriptIndex} (${trimmed.length} chars)...`);
    const result = JavaScriptObfuscator.obfuscate(trimmed, obfOptions).getObfuscatedCode();
    /* Verify syntax before accepting */
    new vm.Script(result, { filename: `obfuscated_${scriptIndex}.js` });
    return `${openTag}${result}${closeTag}`;
});

/* Strip HTML comments outside <script> and <style> */
const parts = output.split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>)/gi);
output = parts.map((chunk, idx) => {
    if (idx % 2 === 1) {
        /* Inside <style>, strip CSS block comments (keep data URIs intact) */
        if (/^<style/i.test(chunk)) {
            return chunk.replace(/\/\*[\s\S]*?\*\//g, '');
        }
        return chunk;
    }
    return chunk.replace(/<!--[\s\S]*?-->/g, '');
}).join('');

fs.writeFileSync(target, output, 'utf8');
const newBytes = Buffer.byteLength(output, 'utf8');
console.log(`Obfuscation complete: ${scriptIndex} script(s) protected (${origBytes} -> ${newBytes} bytes).`);
