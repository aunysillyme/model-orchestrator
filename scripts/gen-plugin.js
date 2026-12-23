#!/usr/bin/env node
// Regenerate the Claude Code bundle, portable role skills and marketplace entries.
// Tests compare both committed packages against their source templates.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { planPortableFiles } from './portable-plugin.js';
import { planPluginFiles, marketplaceManifest, PLUGIN_DIR, ROOT } from '../src/plugin.js';

const files = planPluginFiles();
const portable = planPortableFiles();
for (const [dir, bundle] of [[PLUGIN_DIR, files], [ROOT, portable]]) {
  for (const f of bundle) {
    const abs = join(dir, ...f.rel.split('/'));
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, f.content);
  }
}
writeFileSync(join(ROOT, '.claude-plugin', 'marketplace.json'), JSON.stringify(marketplaceManifest(), null, 2) + '\n');
console.log('Claude and portable plugins regenerated: ' + (files.length + portable.length) + ' files');
