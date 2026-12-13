# Run Codex Web Remote on your own host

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

Specify `--root` more than once for multiple parent directories. Each must already exist. Choose a child directory of a root for project edits. The folder picker accepts absolute paths. Hidden directories, the Web Remote checkout itself and filesystem roots are unsuitable workspaces. Roots constrain the working directory for new or resumed turns. Existing history and active-turn controls are still available across the selected CLI profile. See [security boundaries](../SECURITY.md#what-a-paired-browser-can-do).

Rerunning configure preserves the host key and Worker identity. Passing profiles or roots replaces the corresponding list, so include every entry you want to keep. Restart the connector after changing settings.

## Find a chat after switching accounts

1. Choose the CLI profile that contains the original chat. The active sign-in for that profile appears in the sidebar and in `/status`.
2. The default **Current account** filter follows the app server’s current-login list. On a control device, select **All local chats** below the profile to include other logins in that same `CODEX_HOME`. The selection survives a reload of the tab and is kept separately for each profile. Only the filter value is saved in session storage, never the email or messages.
3. Use **Projects** or **Recent chats** for interactive conversations. Use **Runs** for `codex exec` history. Title search and older pages use the selected filter. Archived records, other profile directories and cloud history are outside this list.
4. **Other account** marks records returned only by the broader local query. The address identifies the active CLI login. The original author’s email is not displayed. Check it before confirming an action. Continuing may send existing chat context to the model under the current login. Filtering does not switch credentials, move chats or restore an interrupted task.
5. Return to **Current account** to narrow the list. View-only browsers always keep this scope and a masked email. If the PC changes accounts while the browser is open, refresh the list and verify the new login before typing again. Unsaved drafts from the previous login are cleared.

[All local chats on mobile](screenshots/local-chats.png) · [Korean account check](screenshots/login-check-ko.png)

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
~/.local/bin/codex-web-remote status
~/.local/bin/codex-web-remote pair --view
```

The installer creates a per-user service and a launcher under `~/.local/bin`. It refuses to overwrite a different service or launcher. It does not change your shell configuration. If the directory is on PATH you can use `codex-web-remote` from any terminal. The service belongs to the logged-in user. Complete logout, sleep or loss of power can disconnect the host.

## Foreground mode

Keep one terminal open in the repository.

```bash
npm run host
```

Use a second terminal in the same checkout.

```bash
npm run remote -- status
npm run remote -- pair --view
```

The foreground process exits with Ctrl+C. It still needs access to Codex's Unix sockets. On Linux, the connector can launch a missing server with `systemd-run --user` using the selected Codex home. You can also start that server yourself with the CLI.

## Pair a browser

1. On the host, run `codex-web-remote status` to see the deployment URL. Open it in a trusted browser on another computer, tablet or phone.
2. Run `codex-web-remote pair --view` on the host to start with read-only access, or `codex-web-remote pair` for control. Add `--window` to display the QR with copy buttons.
3. In the browser, paste the one-time code. If you have a camera, select **Scan QR** to read the invitation without opening a new tab. **Use photo** accepts a QR image already on the device. Delete sensitive screenshots when finished.
4. Check the device name and select **Pair this browser**. A successful scan alone does not register it.
5. Open the project sidebar, choose the host profile and select an existing conversation. To check the connection and current settings, click the status icon or enter `/status`.

### Optional installation

A regular browser tab is enough. On desktop, you can also install the web app from the browser menu. For iPhone, use Safari's **Share → Add to Home Screen → Open as Web App** before pairing, then launch from the icon and use the built-in scanner. [Apple's instructions](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/27/ios/27) cover the menu. On Android, follow [Chrome's web app instructions](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid).

Use a fresh invitation for every browser. A regular browser and an installed web app can have separate storage. Keep both entries only if you use both.

## Host commands

| Command | Effect |
| --- | --- |
| `codex-web-remote status` | Show the URL, connection and device counts |
| `codex-web-remote devices` | List device IDs, names, access and expiration |
| `codex-web-remote pair` | Create a one-use control invitation |
| `codex-web-remote pair --view --window` | Display a view-only invitation in a desktop window |
| `codex-web-remote cancel` | Expire outstanding pairing invitations |
| `codex-web-remote revoke ID` | Disconnect and forget one paired browser |
| `codex-web-remote revoke-all` | Remove every enrollment and unused invitation |
| `codex-web-remote stop` / `start` | Temporarily disconnect or reconnect the host service |
| `codex-web-remote disable` / `enable` | Turn automatic startup off or on and stop or start the service |

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Installed app asks to register again | Open the app first, issue a fresh code, then use its built-in scanner. Clearing site data also removes the key. |
| No camera preview | Check HTTPS and camera permission for the installed app. Close other camera users. Use **Use photo** or paste a code if needed. |
| Code rejected | Confirm the exact deployment URL. Codes expire in 10 minutes, after use or on connector restart. |
| No chats in a profile | Check `CODEX_HOME=/path/to/home codex login status`, then try **Runs**. On a control device, try [All local chats](#find-a-chat-after-switching-accounts) if the login has changed. |
| A chat has another writer | Finish work in its original CLI process. The web client will not force a takeover. |
| Pairing page opens but the host is unavailable | Check host power, network and `codex-web-remote status`. Inspect `journalctl --user -u codex-web-remote.service -n 30 --no-pager` locally. |
| CLI updated, model list unchanged | Compare `codex --version` with the selected home's `codex app-server daemon version`. Avoid restarting a server with active tasks. |

## Upgrading an existing installation

Codex Web Remote was previously named Codex Pocket. When updating an existing checkout, keep the original host directory, Worker name, deployment URL and browser storage. The connector reuses `~/.config/codex-pocket` and `~/.local/state/codex-pocket` when the old configuration exists and no new one has been created. The original `codex-pocket.service` remains in use for those installations.

Update the Git remote, pull the changes and install dependencies in the same checkout.

```bash
git remote set-url origin https://github.com/KyungdaePark/codex-web-remote.git
git pull --ff-only
npm ci
```

Use `npm run remote -- status` even if you have only the old launcher. The installer can add `codex-web-remote` alongside an existing launcher for an unchanged service. The old `POCKET_HOME`, `POCKET_STATE` and `POCKET_CODEX_BIN` environment overrides are still accepted. Do not run two connectors against the same deployment.

## Update and remove

After reviewing changes, run `npm ci` in the checkout. Redeploy with `npm run deploy` if the web app or relay changed. Restart the connector with `systemctl --user restart codex-web-remote.service` for host changes. Registered devices persist. Unused invitations expire.

To retire an installation, revoke all devices while the connector is running, disable the connector, then delete the assigned Worker in your own Cloudflare account. Verify the exact Worker name first. Check the [local file locations](../SECURITY.md#private-files) before removing installation data. Leave your CLI homes intact.
