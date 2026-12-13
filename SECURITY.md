# Security and trust boundaries

Codex Web Remote is designed for one operator pairing personal devices with a Linux computer. It has not undergone an independent security audit. Treat control access like access to your own developer account. Use only on hosts and networks where you have permission.

## What a paired browser can do

- A **view-only** browser is restricted to the current account’s visible chats and runs in each configured profile. The sign-in email is masked in the account UI. The browser can read the contents of visible chats, activity summaries, model settings, and available usage limits. It cannot start, steer, stop, queue or approve work. It can remove its own pairing.
- A **control** browser can see the full signed-in email, opt into **All local chats** for any configured profile, start and continue work, answer supported requests and approve individual actions. This includes devices paired before the scope switch was introduced. Revoke control devices that should not have this access. New web turns use read-only mode by default, with project editing available explicitly. An already running turn keeps its original permissions and may have unrestricted filesystem or command access. Follow-up instructions sent into that turn inherit this risk.
- Profiles separate Codex logins and local histories. All profiles share the host's operating-system user. Do not add a profile if its history should be hidden from a paired device.
- Project roots restrict the working directory selected for new work. They do not isolate accounts or hide past conversations. They do not reduce the permissions of a task you joined.
- The connector exposes a limited set of operations. The browser cannot submit arbitrary JSON-RPC methods. Only the host can issue an invitation. Avoid sensitive prompts or tool output in conversations that paired devices can read.

## Data path

The [Worker](edge/relay.js) serves static files and forwards WebSocket frames through a Durable Object. A single connector connects outbound. The connector authenticates with a bearer secret over TLS. The Worker stores its verifier and receives the bearer on connection. It can see connection metadata, opaque routing identifiers, timing and traffic size. The app does not persist transcripts in the relay.

The host creates 160-bit random, one-use invitations with a ten-minute lifetime. The QR places the invitation in the URL fragment. Use **Scan QR** inside the app to avoid navigating to a scanned link. The packaged decoder processes camera frames and chosen photos locally. Camera use is opt-in. The scanner stops on success, close, leaving the page or timeout. Treat invitations, clipboard history and screenshots as sensitive.

The [wire implementation](public/wire.js) authenticates an ephemeral P-256 exchange with HMAC-SHA-256 and the invitation or device secret. HKDF derives distinct traffic keys for each direction. AES-GCM authenticates ordered messages using per-direction counters. A new device generates a separate random secret during pairing. The [browser](public/session.js) stores a non-exportable Web Crypto key in IndexedDB. The [connector](host/registry.js) stores the corresponding device material on disk.

**The deployment account remains trusted.** An attacker who can change the JavaScript served by your Worker, compromise your browser or access the host user can read or act on data there. Message encryption through the relay cannot protect compromised endpoints. Protect the deployment account and use a screen lock and trusted browser extensions.

The connector uses local Unix sockets for [Codex app servers](host/codex.js). It does not upload Codex login files or publish those sockets. By default, history uses the Codex current-account filter. All local chats is an explicit control-only request to list other non-archived records in the same CLI home. The host checks the requested scope for every conversation, history page and action. The browser confirms the active login before acting on a chat outside the current account list. Earlier messages may become context for the currently signed-in model provider. A change of login or workspace invalidates in-flight browser requests carrying the previous account reference. For older JSONL threads, the [legacy reader](host/archive.js) reads bounded blocks of owner-controlled files inside the verified profile's sessions directory and extracts visible conversation messages. Ordinary Codex requests still go to the model provider through your CLI. The relay does not change those provider policies.

## Private files

| Path on the Linux host | Contents |
| --- | --- |
| `~/.config/codex-web-remote/connector.json` | Host secret, Worker identity, origin, CLI path, profiles and project roots |
| `~/.config/codex-web-remote/hash.secrets.json` | Worker deployment verifier |
| `~/.local/state/codex-web-remote/devices.json` | Paired device secrets and expiry |
| `~/.local/state/codex-web-remote/control.sock` | Local management socket |

Upgraded installations may retain [the original paths](docs/setup.md#upgrading-an-existing-installation). These directories use mode 0700 and private files use 0600. Keep them outside the checkout and web assets. Never commit credentials, device configurations, CLI data or unredacted logs. Environment overrides `CODEX_WEB_REMOTE_HOME` and `CODEX_WEB_REMOTE_STATE` are intended for isolated foreground setups. Do not point them into the public directory.

## Lost device or compromised secret

1. From a trusted terminal, run `codex-web-remote devices` and revoke the affected ID with `codex-web-remote revoke ID`. Use `codex-web-remote cancel` for a leaked, unused invitation.
2. For a wider incident, use `codex-web-remote revoke-all` while the connector is available and then `codex-web-remote disable`. Review tasks that may already have been started.
3. If the host secret or deployment was compromised, retire the Worker, secure the affected accounts and create a fresh installation with new credentials. Review any credentials exposed in chats or files.
4. Revocation stops future access. It cannot erase data already copied to another device.

Please report suspected security problems privately to the repository owner. Do not post pairing codes, authentication files, browser storage or personal transcripts in an issue.
