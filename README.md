# Codex Web Remote

**Browser-based remote control for your local Codex CLI.**

**English** · [한국어](README.ko.md) · [Quick start](#quick-start) · [Screenshots](#screenshots) · [Security](SECURITY.md)

[![Codex Web Remote in a desktop browser with a second browser showing the model and effort picker](docs/screenshots/overview.png)](docs/screenshots/desktop.png)

Open a URL on a laptop, tablet, or phone and pick up a Codex session running on your Linux workstation. Read the latest output, steer the task, and review approval requests in the browser. Your files, running processes, and CLI sign-ins stay on the host.

- **Pair a browser once.** Paste a single-use code or scan a QR. The controlling device needs no CLI, native app, VPN, or SSH client.
- **Choose the host login.** Switch between configured Codex profiles without changing the ChatGPT account on the device in front of you.
- **Keep the workstation private.** The connector reaches your own Cloudflare relay over an outbound WebSocket. You do not need an inbound SSH port or a public Codex app server.

## Why a web remote?

I wanted to check on long-running Codex tasks from a browser, including when I couldn't SSH into the machine or the account in my ChatGPT app differed from the CLI login. Pairing the browser directly with the host lets me choose which local session to continue.

If you use [Claude Code Remote Control](https://code.claude.com/docs/en/remote-control) or [Google Antigravity Remote Control](https://antigravity.google/docs/remote-control/), the workflow will feel familiar. This independent client works with Codex CLI. It supports desktop and mobile browsers, with an optional installable web app.

## What you can control

| Use case | How it works |
| --- | --- |
| **Keep multiple logins** | Choose among explicitly configured `CODEX_HOME` directories. Each uses its own CLI login and visible history. |
| **Find work after changing logins** | On a control device, switch from **Current account** to **All local chats** to see [other logins in this profile](docs/setup.md#find-a-chat-after-switching-accounts). Check the full CLI email before continuing. |
| **Find a conversation** | Group by project or sort by recency. Press **⌘/Ctrl + K** to search titles. Open **Runs** for `codex exec` history. |
| **Read long threads** | Scroll toward the top. The browser loads earlier messages and keeps your place. Use the down arrow to jump to the latest reply. |
| **Steer a running task** | Send input now, queue a follow-up, remove a queued message, or interrupt the active turn. |
| **Review a request** | Answer questions and approve or decline supported commands and file changes. Incomplete previews and broader permission requests stay on the host. |
| **See the active settings** | The composer shows the current or last saved model and reasoning effort. Pick a supported combination for the next turn when idle. Type `/status` to check settings and available usage limits without sending a model prompt. |
| **Manage browser access** | Issue control or view-only invitations. Pair multiple browsers and revoke them individually from the host. |
| **Use it like an app** | Install to a home screen or desktop. The UI follows light/dark mode and uses Korean for Korean browser locales, English otherwise. |

## Screenshots

[Desktop browser](docs/screenshots/desktop.png) · [Answer a request in a desktop tab](docs/screenshots/browser-review.png) · [Project list](docs/screenshots/projects.png) · [All local chats](docs/screenshots/local-chats.png) · [Answer on a phone](docs/screenshots/question.png) · [한국어 화면](docs/screenshots/models-ko.png)

| Pair a browser | Continue a session | Choose model and effort |
|:---:|:---:|:---:|
| [![Pair a browser with a code, camera, or photo](docs/screenshots/pair.png)](docs/screenshots/pair.png) | [![The same web interface on a narrow screen](docs/screenshots/phone.png)](docs/screenshots/phone.png) | [![Model and reasoning controls in dark mode](docs/screenshots/models.png)](docs/screenshots/models.png) |

The screenshots use the working web client with an isolated Codex app server and sample conversations. The browser frame and `codex.example` address on the cover are illustrative. Reproduce the gallery with `npm run screenshots`.

## Quick start

You need a **Linux host** with Node.js 22.19 or later, npm, [Codex CLI](https://developers.openai.com/codex/cli/) signed in with ChatGPT, and a Cloudflare account with Workers and SQLite-backed Durable Objects. The host must stay awake and online. This project was tested with Codex CLI and app-server **0.177.3**.

### 1. Configure your host

Choose a parent directory that contains your projects. Replace `$HOME/code` with an existing directory on your computer.

```bash
git clone https://github.com/KyungdaePark/codex-web-remote.git
cd codex-web-remote
npm ci
codex login status
npm run configure -- --root "$HOME/code" --label studio
```

The connector uses `CODEX_HOME` or `~/.codex` by default. See [multiple profiles and custom paths](docs/setup.md#multiple-profiles) to use a second account.

### 2. Deploy your own relay

```bash
npx wrangler login --device
npm run deploy
```

The deploy command chooses a unique Worker name, uploads the browser app and relay, and saves the resulting HTTPS origin in your private host configuration. You can check the build first with `npm run deploy -- --dry-run`.

### 3. Pair a web browser

On Linux with a systemd user session, install the connector and issue a view-only invitation first.

```bash
npm run install:service
~/.local/bin/codex-web-remote status
~/.local/bin/codex-web-remote pair --view
```

Open the printed HTTPS URL in a trusted browser. Paste the code, name the device, and select **Pair this browser**. On a laptop or desktop, you can now open a project straight from that tab. On a camera-equipped device, **Scan QR** and **Use photo** are also available.

The commands above give you a view-only session. To steer or approve work, run `codex-web-remote pair` on the host and use the new invitation in a browser you trust. Each invitation works once for 10 minutes. Registered devices stay paired for 90 days.

[Multiple profiles](docs/setup.md#multiple-profiles) · [Foreground mode](docs/setup.md#foreground-mode) · [Pairing from an installed web app](docs/setup.md#pair-a-browser) · [Upgrading an existing installation](docs/setup.md#upgrading-an-existing-installation)

> [!IMPORTANT]
> A control device can see the signed-in email and non-archived local history across logins in each configured profile. A view-only device sees a masked address and only the current account’s list. New web turns start read-only by default. Steering a running task or starting a queued message uses the existing session's permissions, which can include full access. Review the [trust boundaries](SECURITY.md) before pairing a device.

## How it connects

```text
Paired web browser ──────── WSS ──► Cloudflare Worker + Durable Object
                                                ▲
                                                │ outbound WSS
                                    Web Remote connector on Linux
                                                │ local Unix sockets
                                       Codex app servers
```

The connector opens an outbound connection. You do not need to expose SSH or a Codex TCP port. The browser and connector encrypt message contents before the relay forwards them. Cloudflare still serves the browser code and can see connection metadata. Keep control of your deployment account.

Codex Web Remote uses the [Codex App Server protocol](https://learn.chatgpt.com/docs/app-server). Browser pairing is independent of [ChatGPT Remote](https://learn.chatgpt.com/docs/remote-connections). Codex Web Remote requires a live connection and does not send push notifications. Sessions with a separate writer, such as a standalone CLI process, may need to be continued on that original client.

## How it was built

> **Built in two turns with GPT-6.3 Astra.** The first turn produced a working remote client with encrypted pairing and multiple Codex profiles. The second added the project sidebar, continuous scrollback, and model and reasoning controls. The in-app QR scanner, English interface, and installation tools came later.

[Setup and troubleshooting](docs/setup.md) · [Security model](SECURITY.md) · [Tests and screenshots](docs/development.md) · [Third-party notices](NOTICE.md)

*Independent project. OpenAI does not maintain or endorse Codex Web Remote.*
