# Development and verification

[README](../README.md) · [Setup](setup.md) · [Security](../SECURITY.md)

## Source map

| Directory | Responsibility |
| --- | --- |
| [host](../host) | Linux connector, Unix-socket CLI, Codex RPC filtering, pairing registry, legacy history reader |
| [edge](../edge) | Cloudflare Worker serving static assets and a hibernating Durable Object that routes connections |
| [public](../public) | Browser UI, English and Korean labels, local QR decoder, pagination, device key storage, wire protocol |
| [tools](../tools) | Host configuration, deployment, service installation, local test lab, reproducible screenshots |
| [test](../test) | Unit tests, disposable Codex homes, deterministic local model provider and browser checks |

## Run the tests

Use Node.js 22.19 or later on Linux with Codex CLI installed. The integration fixture requires Codex's Unix app-server transport. It writes an isolated temporary CLI home and sends test prompts to a deterministic loopback server.

```bash
npm ci
npm test
npm audit
npx playwright install --with-deps chromium webkit
npm run test:browser
npm run test:history
```

The browser tests also need Bash, curl and setsid. The lab binds Wrangler on `127.0.0.1:18427` and its inspector on `127.0.0.1:19384`. Keep those ports free. If you have a compatible Chrome installation, set `CHROME_PATH` to the executable. See [Playwright browser installation](https://playwright.dev/docs/browsers).

| Command | Checks |
| --- | --- |
| `npm test` | Key agreement, message integrity and replay rejection, invitation races, expiry, revocation, configuration, older history, supported model choices, queue and approval handling |
| `npm run test:browser` | Registration, photo decoding, simulated camera frames, denied permissions, cancellation, reconnect, per-profile history scope, masked view-only access, cross-login confirmation, follow-ups and one-time file approval |
| `npm run test:history` | Long conversation with 82 user messages, delayed paging, reading position, no duplicates, desktop and mobile layout, model and effort selection, `/status` |
| `npm run deploy -- --dry-run` | Local Wrangler build after host configuration |
| `npm run build:qr` | Rebuild the same-origin QR decoder from the locked jsQR distribution |

The browser lab uses simulated video and mobile-size WebKit. For a physical iPhone check, install from Safari, launch from the Home Screen, pair using **Scan QR**, close and reopen the app, then revoke that test device. Also try denying permission and using **Use photo**. The installed app should remain in the foreground after a scan.

### Optional checks against an existing deployment

These commands connect to the configured host, register temporary view-only browsers, and remove those test registrations afterwards. Run them only on a host you control. They may read real thread metadata and visible messages. They do not take production screenshots. The final command expects `CODEX_THREAD_ID` to refer to a long conversation visible to the current account in the main profile.

```bash
node test/scan.mjs --live-view
node test/relay.mjs --live-view
node test/connected-view.mjs --live-view
```

## Reproduce the gallery

```bash
npm run screenshots
```

This starts the isolated lab and captures the working interface in English and Korean with sample data. The desktop and phone images are also composed into [the overview](screenshots/overview.png) and [a 1280 × 640 social preview](social-preview.png). Review the output before committing. Never photograph a real pairing invitation, private profile or personal session for the gallery.

## Recheck compatibility

The integration suite was exercised with Codex CLI and app-server 0.177.3. Run it again before updating the server. Pay particular attention to model capabilities, the schema of approval prompts, and the separation between a running task's permissions and a new turn's defaults. See the [Codex App Server reference](https://learn.chatgpt.com/docs/app-server).
