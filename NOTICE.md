# Project and third-party notices

Codex Web Remote is an independent client. Codex, ChatGPT and GPT are names used to identify the OpenAI products and models the client works with. This repository does not include Codex binaries, model weights, account credentials or an OpenAI endorsement.

## Browser distribution

[**jsQR 1.4.0**](https://github.com/cozmo/jsQR) by Cosmo Wolfe and contributors is distributed under the [Apache License 2.0](public/vendor/jsqr.LICENSE.txt). The copy in [public/vendor/jsqr.js](public/vendor/jsqr.js) was bundled and minified for browser use with esbuild. Run `npm run build:qr` to rebuild it from the pinned npm package. This copy loads from the same origin when a user chooses the scanner or a photo.

## Host packages

- [ws](https://github.com/websockets/ws) provides the Node.js WebSocket client under the MIT license.
- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase generates QR codes on the host under the MIT license.

See [package.json](package.json) and the [lockfile](package-lock.json) for the dependency versions. Each third-party dependency retains its own license. This project does not grant a separate open-source license for its original code.
