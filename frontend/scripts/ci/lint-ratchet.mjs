#!/usr/bin/env node
/**
 * ESLint ratchet: the error count may go down, never up.
 *
 * The codebase carries historical ESLint errors (mostly `any` in the providers).
 * Instead of failing CI on all of them, this script compares the current count with
 * the committed baseline (`.lint-baseline.json`) and fails only on regressions.
 * Run with `--update` to lower the baseline after a cleanup.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(new URL('../..', import.meta.url).pathname);
const baselinePath = resolve(root, '.lint-baseline.json');
const update = process.argv.includes('--update');

const result = spawnSync('npx', ['eslint', '.', '-f', 'json'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: process.platform === 'win32' });
if (!result.stdout) {
    console.error(result.stderr || 'ESLint produced no output');
    process.exit(2);
}
const report = JSON.parse(result.stdout);
const errors = report.reduce((sum, file) => sum + file.errorCount, 0);
const warnings = report.reduce((sum, file) => sum + file.warningCount, 0);

const baseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')) : { errors: Number.POSITIVE_INFINITY, warnings: Number.POSITIVE_INFINITY };

console.log(`ESLint: ${errors} errors, ${warnings} warnings (baseline ${baseline.errors} errors, ${baseline.warnings} warnings)`);

if (update) {
    writeFileSync(baselinePath, JSON.stringify({ errors, warnings, updatedAt: new Date().toISOString().slice(0, 10) }, null, 2) + '\n');
    console.log(`Baseline written to ${baselinePath}`);
    process.exit(0);
}

if (errors > baseline.errors) {
    console.error(`\nLint regression: ${errors - baseline.errors} new error(s). Fix them or, after an intentional change, run "npm run lint:baseline".`);
    // Show the files that carry errors to help locate the regression
    for (const file of report.filter(f => f.errorCount > 0).sort((a, b) => b.errorCount - a.errorCount).slice(0, 15)) {
        console.error(`  ${file.errorCount.toString().padStart(3)}  ${file.filePath.replace(root + '/', '')}`);
    }
    process.exit(1);
}
if (errors < baseline.errors) {
    console.log(`Nice: ${baseline.errors - errors} fewer error(s) than the baseline. Run "npm run lint:baseline" to lock it in.`);
}
