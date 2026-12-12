# Run Codex Pocket on your own host

[English](../README.md) · [한국어](../README.ko.md) · [Security](../SECURITY.md)

## Requirements

- A Linux workstation that can stay awake, with a systemd user session, Node.js 22.19 or newer, npm, and an installed [Codex CLI](https://developers.openai.com/codex/cli/). Use a network and device on which remote access is permitted.
- A ChatGPT login in each CLI home. The connector uses Codex's local app-server interface. The tested CLI and server version is 0.177.3. Experimental methods may change between releases.
- A Cloudflare account with a `workers.dev` subdomain, Workers, and [SQLite-backed Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/). Check your account's quotas and pricing before deployment.
- A modern HTTPS browser with Web Crypto and IndexedDB. Use a trusted browser profile with site storage enabled. The optional desktop QR window uses Python 3 and Tk.

Run `npm ci` in the checkout. Keep development dependencies installed for the Wrangler CLI and the test tools. Check that `codex login status` reports a ChatGPT login. Use `codex app-server daemon version` to inspect a running server. A missing socket before the first connection is normal.

## Multiple profiles

Create separate CLI homes and sign in to each one using the official CLI. Use names that make sense on a small screen.

```bash
mkdir -p "$HOME/.codex-work"
chmod 700 "$HOME/.codex-work"
CODEX_HOME="$HOME/.codex-work" codex login

npm run configure -- \
  --label studio \
  --root "$HOME/code" \
  --profile main="$HOME/.codex" \
  --profile work="$HOME/.codex-work"
```

Each `--profile` takes `name=/absolute/home`. Names must have 1–32 lowercase ASCII letters, digits, underscores or hyphens, starting with a letter or digit. The connector does not copy authentication files. To find Codex outside PATH, pass `--codex /absolute/path/to/codex`.

Specify `--root` more than once for multiple parent directories. Each must already exist. Choose a child directory of a root for project edits. The folder picker accepts absolute paths. Hidden directories, the Pocket checkout itself and filesystem roots are unsuitable workspaces. Roots constrain the working directory for new or resumed turns. Existing history and active-turn controls are still available across the selected CLI profile. See [security boundaries](../SECURITY.md#what-a-paired-browser-can-do).

Rerunning configure preserves the host key and Worker identity. Passing profiles or roots replaces the corresponding list, so include every entry you want to keep. Restart the connector after changing settings.

## Deploy a private installation

```bash
npx wrangler login --device
npx wrangler whoami
npm run deploy -- --dry-run
npm run deploy
```

Use your own account. The deployment tool reads the generated Worker name from the local host configuration and sends the host key's SHA-256 verifier as a Worker secret. The key itself stays on the computer. The tool saves the returned HTTPS origin to the local configuration. The page is reachable by URL. Conversations require a registered device. Repository privacy is independent of deployment access.

## Start at login

```bash
npm run install:service
~/.local/bin/codex-pocket status
~/.local/bin/codex-pocket pair --view
```

The installer creates a per-user service and a launcher under `~/.local/bin`. It refuses to overwrite a different service or launcher. It does not change your shell configuration. If the directory is on PATH you can use `codex-pocket` from any terminal. The service belongs to the logged-in user. Complete logout, sleep or loss of power can disconnect the host.

## Foreground mode

Keep one terminal open in the repository.

```bash
npm run host
```

Use a second terminal in the same checkout.

```bash
npm run pocket -- status
npm run pocket -- pair --view
```

The foreground process exits with Ctrl+C. It still needs access to Codex's Unix sockets. On Linux, the connector can launch a missing server with `systemd-run --user` using the selected Codex home. You can also start that server yourself with the CLI.

## Pair a phone

1. Open the exact HTTPS URL printed by `codex-pocket status`. For iPhone, use Safari's **Share → Add to Home Screen → Open as Web App**, then open the icon. [Apple's instructions](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/27/ios/27) cover the menu.
2. On your computer, run `codex-pocket pair --view` to start with read-only access, or `codex-pocket pair` for control. Use `--window` to display a desktop QR and copy buttons.
3. Tap **Scan QR** inside Pocket and allow camera access. Point the phone at the code. The scanner extracts the invitation without following the URL. If you have a QR image on this device, choose **Use photo**. Delete sensitive screenshots when finished.
4. Check the device name and tap **Pair this browser**. This step creates the registered device. A successful scan alone does not register it.

Use a fresh invitation for every browser. A regular browser and an installed web app may have separate storage. Keep both entries only if you use both. On Android, follow [Chrome's web app instructions](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid). On desktop, install the app from the browser menu.

## Host commands

| Command | Effect |
| --- | --- |
| `codex-pocket status` | Show the URL, connection and device counts |
| `codex-pocket devices` | List device IDs, names, access and expiration |
| `codex-pocket pair` | Create a one-use control invitation |
| `codex-pocket pair --view --window` | Display a view-only invitation in a desktop window |
| `codex-pocket cancel` | Expire outstanding pairing invitations |
| `codex-pocket revoke ID` | Disconnect and forget one paired browser |
| `codex-pocket revoke-all` | Remove every enrollment and unused invitation |
| `codex-pocket stop` / `start` | Temporarily disconnect or reconnect the host service |
| `codex-pocket disable` / `enable` | Turn automatic startup off or on and stop or start the service |

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Installed app asks to register again | Open the app first, issue a fresh code, then use its built-in scanner. Clearing site data also removes the key. |
| No camera preview | Check HTTPS and camera permission for the installed app. Close other camera users. Use **Use photo** or paste a code if needed. |
| Code rejected | Confirm the exact deployment URL. Codes expire in 10 minutes, after use or on connector restart. |
| No chats in a profile | Check `CODEX_HOME=/path/to/home codex login status`, then try **Runs**. Pocket filters by the current login. |
| A chat has another writer | Finish work in its original CLI process. Pocket will not force a takeover. |
| Pairing page opens but the host is unavailable | Check host power, network and `codex-pocket status`. Inspect `journalctl --user -u codex-pocket.service -n 30 --no-pager` locally. |
| CLI updated, model list unchanged | Compare `codex --version` with the selected home's `codex app-server daemon version`. Avoid restarting a server with active tasks. |

## Update and remove

After reviewing changes, run `npm ci` in the checkout. Redeploy with `npm run deploy` if the web app or relay changed. Restart the connector with `systemctl --user restart codex-pocket.service` for host changes. Registered devices persist. Unused invitations expire.

To retire an installation, revoke all devices while the connector is running, disable the connector, then delete the assigned Worker in your own Cloudflare account. Verify the exact Worker name first. Check the [local file locations](../SECURITY.md#private-files) before removing installation data. Leave your CLI homes intact.
