// Build a same-origin, lazy-loaded QR reader. Keep the Apache-2.0 notice with it.
import {build} from 'esbuild';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
mkdirSync('public/vendor',{recursive:true});
await build({
  entryPoints:[require.resolve('jsqr')],format:'esm',bundle:true,minify:true,platform:'browser',legalComments:'inline',
  banner:{js:'/*! jsQR 1.4.0, Apache-2.0. Bundled and minified for Codex Web Remote. See jsqr.LICENSE.txt */'},
  outfile:'public/vendor/jsqr.js'
});
const license=readFileSync('node_modules/jsqr/LICENSE','utf8').trimEnd();
writeFileSync('public/vendor/jsqr.LICENSE.txt',license+'\n');
