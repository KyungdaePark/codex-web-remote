# Codex Pocket

**English** · [한국어](README.ko.md) · [Quick start](#quick-start) · [Screenshots](#on-your-phone) · [Security](SECURITY.md)

[![Codex Pocket on desktop and phone, with a running conversation and the model picker](docs/screenshots/overview.png)](docs/screenshots/desktop.png)

**Start a task on your Linux computer. Pick it up on your phone.** Open a local Codex conversation, answer a question, review a file change, or queue the next message from a paired browser. Your project, CLI sign-in, and running task stay on the computer.

I built Pocket for a specific problem. Sometimes I couldn't SSH into my workstation, and sometimes the ChatGPT account on my phone was different from the account running Codex. Pocket pairs the browser with my computer, so I can choose the right CLI profile without signing out of ChatGPT.

> **Built in two turns with GPT-6.3 Astra.** The first turn produced a working remote client with encrypted pairing and multiple Codex profiles. The second added the project sidebar, continuous scrollback, and model and reasoning controls. The in-app QR scanner, English interface, and installation tools came later.

## On your phone

| Pair inside the app | Read the same chat | Choose model and effort |
|:---:|:---:|:---:|
| [![QR scan and photo import on a phone](docs/screenshots/pair.png)](docs/screenshots/pair.png) | [![Conversation and composer on a phone](docs/screenshots/phone.png)](docs/screenshots/phone.png) | [![Model and reasoning controls in dark mode](docs/screenshots/models.png)](docs/screenshots/models.png) |

[Full desktop view](docs/screenshots/desktop.png) · [Project list](docs/screenshots/projects.png) · [A question waiting for your answer](docs/screenshots/question.png) · [한국어 화면](docs/screenshots/models-ko.png)

These are captures of the working app with an isolated Codex app server and sample conversations. You can reproduce them with `npm run screenshots`.

## What you can do

| Use case | How it works |
| --- | --- |
| **Keep multiple logins** | Choose among explicitly configured `CODEX_HOME` directories. Each uses its own CLI login and visible history. |
| **Find a conversation** | Group by project or sort by recency. Press **⌘/Ctrl + K** to search titles. Open **Runs** for `codex exec` history. |
| **Read long threads** | Scroll toward the top. Pocket loads earlier messages and keeps your place. Use the down arrow to jump to the latest reply. |
| **Steer a running task** | Send input now, queue a follow-up, remove a queued message, or interrupt the active turn. |
| **Review a request** | Answer questions and approve or decline supported commands and file changes. Incomplete previews and broader permission requests stay on the host. |
| **See the active settings** | The composer shows the current or last saved model and reasoning effort. Pick a supported combination for the next turn when idle. Type `/status` to check settings and available usage limits without sending a model prompt. |
| **Pair a second device** | Create a single-use QR for control or view-only access. Revoke individual browsers from the host. |
| **Use it like an app** | Install to a home screen or desktop. The UI follows light/dark mode and uses Korean for Korean browser locales, English otherwise. |

## Quick start

You need a **Linux host** with Node.js 22.19 or later, npm, [Codex CLI](https://developers.openai.com/codex/cli/) signed in with ChatGPT, and a Cloudflare account with Workers and SQLite-backed Durable Objects. The host must stay awake and online. This project was tested with Codex CLI and app-server **0.177.3**.

### 1. Configure your host

Choose a parent directory that contains your projects. Replace `$HOME/code` with an existing directory on your computer.

```bash
git clone https://github.com/KyungdaePark/codex-pocket.git
cd codex-pocket
npm ci
codex login status
npm run configure -- --root "$HOME/code" --label studio
```

Pocket uses `CODEX_HOME` or `~/.codex` by default. See [multiple profiles and custom paths](docs/setup.md#multiple-profiles) to use a second account.

### 2. Deploy your own relay

```bash
npx wrangler login --device
npm run deploy
```

The deploy command chooses a unique Worker name, uploads the browser app and relay, and saves the resulting HTTPS origin in your private host configuration. You can check the build first with `npm run deploy -- --dry-run`.

### 3. Start the connector and pair

On Linux with a systemd user session, install the connector and issue a view-only invitation first.

```bash
npm run install:service
~/.local/bin/codex-pocket status
~/.local/bin/codex-pocket pair --view
```

Open the printed URL on your phone. For an installed iPhone web app, **add it to the Home Screen first**, launch it from the icon, and tap **Scan QR** inside Pocket. This keeps pairing in the app instead of switching to Safari. You can also use **Use photo** or paste the code. Confirm the device name and tap **Pair this browser**.

Each code works once for 10 minutes. Pairings last 90 days. Run `codex-pocket pair` without `--view` when you want control. Use [the foreground setup](docs/setup.md#foreground-mode) if you prefer to run the connector manually.

> [!IMPORTANT]
> A control device can act through your local Codex logins. New web turns start read-only by default. Steering a running task or starting a queued message uses the existing session's permissions, which can include full access. Review the [trust boundaries](SECURITY.md) before pairing a device.

## How it connects

```text
Phone or desktop browser ── WSS ──► Cloudflare Worker + Durable Object
                                                ▲
                                                │ outbound WSS
                                    Pocket connector on Linux
                                                │ local Unix sockets
                                       Codex app servers
```

The connector opens an outbound connection. You do not need to expose SSH or a Codex TCP port. The browser and connector encrypt message contents before the relay forwards them. Cloudflare still serves the browser code and can see connection metadata. Keep control of your deployment account.

Pocket is a personal client built on the [Codex App Server protocol](https://learn.chatgpt.com/docs/app-server). It does not change the login rules of ChatGPT Remote. It has no offline history or push notifications. Sessions with a separate writer, such as a standalone CLI process, may need to be continued on that original client.

[Setup and troubleshooting](docs/setup.md) · [Security model](SECURITY.md) · [Tests and screenshots](docs/development.md) · [Third-party notices](NOTICE.md)

*Independent project. OpenAI does not maintain or endorse Codex Pocket.*
