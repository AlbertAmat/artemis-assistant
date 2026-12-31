<div align="center">

# Artemis Assistant

**A voice assistant that stays at home.**

An open-source, self-hosted alternative to Alexa for any [ESPHome voice speaker](#connect-a-speaker), including an Echo Dot freed from Fire OS.
One Docker container, **English, Spanish and Catalan**, no GPU and no AI model required.

[![Docker image](https://github.com/AlbertAmat/artemis-assistant/actions/workflows/docker.yml/badge.svg)](https://github.com/AlbertAmat/artemis-assistant/actions/workflows/docker.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node 20+](https://img.shields.io/badge/node-20%2B-339933)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

[Quick start](#quick-start) · [What you can say](#what-you-can-say) · [Integrations](#integrations) · [Connect a speaker](#connect-a-speaker) · [Roadmap](#roadmap) · [Contributing](CONTRIBUTING.md)

</div>

![A tour of the web: asking in the chat, the live dashboard, confirming, integrations, voice and activity](docs/tour.gif)

<sub>Demo data and simulated services.</sub>

> **Project status: early.** The test suite passes and the container starts and understands commands in all three languages, but it has **not yet been tried with a real speaker** or against the real services. Expect rough edges, and please [report them](https://github.com/AlbertAmat/artemis-assistant/issues).

## Why

- **Your voice stays home.** Speech recognition (Whisper) and speech synthesis (Piper) run inside the container.
- **AI is optional.** Use fixed commands (instant, runs on modest hardware) or a local model through [Ollama](https://ollama.com).
- **It controls your stuff,** not someone's cloud: Home Assistant, Plex, Jellyfin, Nextcloud, your own HTTP APIs and more.
- **Dangerous actions are confirmed by code,** never by the model.

```mermaid
flowchart LR
  speaker[ESPHome voice speaker] <-->|ESPHome API| app
  subgraph app[One container on your server]
    stt[Whisper] --> brain[Fixed commands or Ollama] --> tts[Piper]
  end
  brain <--> services[Your services]
  browser[Web UI] <--> app
```

You do not need a speaker to try it: the web chat does everything by text.

## Quick start

You need Docker on a 64-bit x86 machine.

```bash
# A master key that encrypts everything the assistant stores. Keep a copy.
mkdir -p ~/assistant-secret
openssl rand -hex 32 > ~/assistant-secret/master.key
sudo chown 1000:1000 ~/assistant-secret/master.key
sudo chmod 400 ~/assistant-secret/master.key

docker run -d --name assistant --restart unless-stopped \
  -p 8787:8787 \
  -v assistant-data:/data \
  -v ~/assistant-secret/master.key:/run/master.key:ro \
  -e MASTER_KEY_FILE=/run/master.key \
  --read-only --tmpfs /tmp \
  --cap-drop ALL --security-opt no-new-privileges \
  ghcr.io/albertamat/artemis-assistant:latest

docker logs assistant     # first access code, to create your user
```

Open `http://SERVER_IP:8787`, create your user and configure everything from the web. The first start downloads the voice models, so give it a few minutes. The container uses about 500 MB of RAM while idle.

On Unraid, put the key under `/mnt/user/appdata/`.

**Update:** `docker pull ghcr.io/albertamat/artemis-assistant:latest`, then `docker rm -f assistant` and run the command above again. Your data stays in the volume.

**Build it yourself:** `docker build -t assistant .`

> While the repository is private, the image is too: sign in first with `docker login ghcr.io` and a [classic token](https://github.com/settings/tokens) with `read:packages`.

## Choose how it understands you

Set it in **Integrations → Assistant → Mode**.

| | Fixed commands | AI (Ollama) |
|---|---|---|
| Needs | nothing else | an Ollama server and a model |
| Speed | instant | depends on your hardware; slow without a GPU |
| Understands | the phrasings it knows | free-form requests |
| Writing emails | no | yes |

For AI mode, run Ollama wherever you like (`ollama pull qwen3:8b`, or `qwen3:4b` without a GPU) and set its URL on the web. Thinking mode is off by default so it answers sooner.

Then pick your language and voice in **Voice → Language and voice**.

### With Claude

Fixed commands answer first. Only a sentence they do not understand goes to Claude, which picks the action; the assistant runs it, with the same confirmations. Claude receives that sentence and the list of possible actions (including the names and descriptions of your custom APIs), **never the results** (mail, calendar, files). Choose how in **Mode**:

**Claude API.** Put a key from the [Claude Console](https://platform.claude.com/) in **Integrations → Claude**. It is stored encrypted and billed per use to that account. This is the option to use if you share or host this for others.

**Your own Claude Code (personal use).** It uses your plan's limits.

1. Add the variable `INSTALL_CLAUDE=true` to the container and start it. It installs Claude Code into `/data`.
2. Open the container console (in Unraid: click the icon → **Console**), run `claude`, type `/login`, open the link it shows and paste the code back.
3. On the web, choose **Mode → Fixed commands, then your Claude Code**.

- It runs without any tools. The image does not include Claude Code and the assistant never touches your login.
- [Anthropic's terms](https://code.claude.com/docs/en/legal-and-compliance) ask developers of products to use API keys, so treat this as a personal setup.
- The login is stored by Claude Code in `/data/claude-home`, **not encrypted** with your master key.

## What you can say

Fixed commands work in all three languages; answers come in the one you selected. Politeness and filler words are ignored. Say "help", "ayuda" or "ajuda" to hear the commands for whatever you have set up.

| | English | Castellano | Català |
|---|---|---|---|
| Lights | turn on the living room light | enciende la luz del salón | encén el llum del menjador |
| Everything | turn off all the lights | apaga todas las luces | apaga tots els llums |
| Last device | turn it off | apágala | apaga'l |
| Sensors | what is the temperature in the bedroom | qué temperatura hace en el salón | quina temperatura fa al menjador |
| Timers | set a timer for 10 minutes | pon 10 minutos | temporitzador de 10 minuts |
| Alarms | wake me up at half past seven | despiértame a las siete y media | desperta'm a dos quarts de vuit |
| Reminders | remind me to call mum tomorrow at 6 pm | recuérdame sacar la basura en media hora | recorda'm treure les escombraries d'aquí a 2 hores |
| Calendar | what do I have tomorrow | apunta dentista el viernes a las 10 | què tinc demà |
| Mail and news | do I have new mail | léeme las noticias | tinc correu nou |
| Media | who is watching Plex | actualiza Plex | busca Dune al Plex |
| Downloads | download Big Buck Bunny | descarga el segundo | com van les descàrregues |
| Server | is everything ok | cómo está el servidor | va tot bé |
| Calls | call Ana | llama a Ana con mi móvil | truca a la mare |
| Briefing | good morning | resumen del día | bon dia |

- If several devices match, it asks which one; answer with just "the ceiling one".
- You can chain orders: "turn on the light and refresh Plex".
- It does not reason: an unexpected phrasing is not understood. Everything said is listed under **Activity**, which is where to look when adding commands.

## Dashboard

The first page of the web shows what the assistant is doing, live: running timers and alarms with their countdown, what is ringing or playing, anything waiting for confirmation, lists and notes, the weather, routines, queues and alerts from your services, and recent activity. From there you can stop an alarm, confirm or cancel, and remove items.

![Dashboard](docs/dashboard.png)

## Everyday assistant

| What | Say (English; Spanish and Catalan work too) |
|---|---|
| Named timers | "set a 10 minute timer for the pizza", "how long is left for the pizza", "cancel the pizza timer" |
| Alarms that ring until stopped | "wake me up at half past seven", "stop", "snooze 5 minutes" |
| Repeating alarms and reminders | "set an alarm every weekday at 7", "remind me every monday to take the bins out" |
| Weather | "what is the weather tomorrow", "will it rain on monday", "weather in London" |
| Lists and notes | "add milk to the shopping list", "note that the car is on level 2", "where did I park the car" |
| Sums and units | "what is 15% of 80", "how many miles are in 10 kilometers" |
| Radio and music | "play radio BBC", "play music by Serrat" (needs Navidrome), "volume up", "stop the music" |
| Birthdays | "upcoming birthdays", "when is Ana's birthday" (from Nextcloud contacts) |

- **Location:** set it in **Integrations → Weather**, as a town or `latitude,longitude`.
- **Routines:** in **Integrations → Routines**, give a phrase ("good night") and the orders it runs, separated by `;`. Add a time such as `07:00 weekdays` to have it run by itself.
- **Do not disturb:** set quiet hours in **Integrations → Do not disturb**, or say "do not disturb until 8". Notices are not spoken (your phone still gets them) and are told when it ends; the speaker is turned down. Alarms and timers ring at normal volume. The volume change has not been tried on a real speaker.
- **Alarms** ring every 10 seconds for about 2 minutes. Say "stop" or hold any button. Hearing you over the alarm has not been tried on real hardware.
- **Radio and music** need a speaker with a media player, and have not been tried on one.

## Integrations

Each one is enabled by filling in its settings.

![Integrations](docs/integrations.png)

| Service | What it does |
|---|---|
| Home Assistant | read states; switch lights, plugs, fans and scenes |
| Nextcloud | calendar events, search files and contacts, call a contact |
| Plex | refresh libraries, search, see what is playing |
| Jellyfin | refresh the library (also when a download finishes) |
| Sonarr and Radarr | upcoming releases and queue (read only) |
| qBittorrent | search and download, with a notice when finished |
| Uptime Kuma | monitor status, and alerts when something goes down or recovers |
| Mail (IMAP/SMTP) | read unread mail; send mail (AI mode) |
| Unraid, UPS (apcupsd), backups | server status, battery, last backup |
| RSS/Atom | headlines from your feeds |
| Vaultisse | health check, stats and outage alert |
| ntfy | notifications and confirmation buttons on your phone |
| Any HTTP API | see below |

Reminders, timers and a daily briefing are built in.

### Self-hosted services

Pick yours in **Integrations** (there is a search box). Each one only offers orders once its settings are filled in. All of them answer in the three languages; the example is the English one.

| Area | Service | What it tells you | Say |
|---|---|---|---|
| Server | Portainer | Docker containers (read only) | "which containers are stopped" |
| Server | Glances | CPU, memory and disks | "CPU usage" |
| Server | Prometheus | Firing alerts | "Prometheus alerts" |
| Server | Grafana | Firing alerts | "Grafana alerts" |
| Server | Healthchecks | Cron job monitoring | "did any cron job fail" |
| Server | Gitea / Forgejo | Notifications and pull requests | "Gitea notifications" |
| Network | Pi-hole | DNS ad blocking (v6) | "how is Pi-hole" |
| Network | AdGuard Home | DNS ad blocking | "how is AdGuard" |
| Network | Nginx Proxy Manager | Certificates about to expire | "when do my certificates expire" |
| Network | Tailscale | Which devices are online | "which devices are online" |
| Network | Syncthing | File synchronisation | "is everything synced" |
| Media | Immich | Photo library | "how many photos do I have" |
| Media | Overseerr / Jellyseerr | Media requests | "are there any pending requests" |
| Media | Lidarr | Music download queue | "how is Lidarr" |
| Media | SABnzbd | Usenet downloads | "how is SABnzbd" |
| Media | Transmission | BitTorrent client | "how is Transmission" |
| Media | Navidrome | Who is listening to music | "who is listening to music" |
| Home | Frigate | Camera detections | "what did the cameras see" |
| Home | Mealie | Meal plan (v2 or later) | "what's for dinner" |
| Home | Grocy | Food stock | "what is about to expire" |
| Personal | Paperless-ngx | Scanned documents | "find the car insurance in Paperless" |
| Personal | Miniflux | Unread articles | "unread articles" |

Pi-hole and AdGuard Home can also pause ad blocking ("pause ad blocking for 10 minutes"), after you confirm. Everything else here only reads.

**These connectors are new and have only been tested against simulated replies.** If one fails on your server, please [open an issue](https://github.com/AlbertAmat/artemis-assistant/issues/new/choose).

To add another, describe it in [`src/services/`](src/services/): address, settings, phrases and what to read. The web card and the settings come from that.

### Your own APIs

In **Integrations → Custom APIs → Add API**, add as many as you want:

- **Name** and **description** (in AI mode the description tells the model when to use it).
- **URL**. `{{something}}` is a parameter filled in on each request, never in the host name.
- **Method**. `GET` runs directly; `POST`, `PUT` and `PATCH` ask for confirmation; `DELETE` can only be confirmed on your phone.
- **Authentication**: none, bearer token, user and password, or a key in a header such as `X-Api-Key`.

Tokens are stored encrypted, are never sent back to the browser and only travel to the server they were saved for. Redirects are not followed. In fixed-command mode, say "run <name>" ("ejecuta", "executa").

### Notes on some services

- **Spotify:** needs Premium. Create an app at [developer.spotify.com](https://developer.spotify.com/dashboard) with the redirect URI `http://127.0.0.1:8787/spotify`, put its Client ID in the Spotify card, save and press **Connect account**. Turn Spotify Connect on in your speaker, then say "play Yesterday on Spotify", "next" or "pause". Spotify asks to connect again every 180 days. Not tried with a real account yet.
- **Songs into Nextcloud:** set a folder in the Nextcloud card and say "download the song …". It finds it on YouTube with [yt-dlp](https://github.com/yt-dlp/yt-dlp), tells you what it found and saves the audio only after you confirm. Say "play me a sample" to hear 20 seconds from the middle on the speaker first (nothing is saved). Downloading may be against YouTube's terms and the song may be copyrighted: use it for what you are allowed to copy. YouTube changes often; pulling a newer image updates yt-dlp.
- **Lists on your phone:** create two lists in the Nextcloud Tasks app and write their names in the Nextcloud card (`Task list for shopping` and `for to-dos`). The assistant then adds to them, and what you remove is ticked, not erased. What was already on its own lists is uploaded the first time.
- **Verification codes:** set `MAIL_CODES` to `true` in the Mail card to ask "tell me the verification code". It reads mail of the last 15 minutes, picks the code without any AI and does not write it to the activity log. **Anyone who can talk to the speaker can hear your codes**, so it is off by default.
- **Mail:** Proton Mail works through Proton Mail Bridge (paid plan). `MAIL_SELF_SIGNED=true` skips certificate verification.
- **Unraid:** use a read-only API key.
- **Backups:** call this at the end of your backup script:
  `curl -fsS -X POST -H "Authorization: Bearer HEARTBEAT_TOKEN" http://SERVER_IP:8787/heartbeat/borg`
- **Vaultisse:** the stats URL must return JSON, for example `{"users": 12}`.

## Connect a speaker

The first time you sign in, a setup guide asks which speaker you have (ESPHome, an Amazon Echo to move to TECHO5, or none yet) and walks you through preparing it, linking it and the basic settings. Open it again with **Integrations → Setup guide**.

The assistant talks the [ESPHome voice assistant](https://esphome.io/components/voice_assistant.html) protocol, so it is not tied to one device. A speaker needs:

- ESPHome's `voice_assistant` component with a microphone and a speaker or media player.
- **A wake word detected on the device** (`micro_wake_word`) or a button. Server-side wake word detection is not supported.
- The native API with encryption and **no key set**, so the assistant can give the device its own on first connection:

```yaml
api:
  encryption:
```

| Device | Notes |
|---|---|
| Echo Dot 5th generation with TECHO5 | [Step-by-step guide](docs/echo-dot.md). Adds phone calls and button actions |
| Other ESPHome voice satellites (ESP32-S3 boards and ready-made speakers) | Should work if they meet the above |

**None of them has been tried yet.** If you connect one, please [tell us how it went](https://github.com/AlbertAmat/artemis-assistant/issues/new/choose).

Then, on the web:

| Where | Field | Value |
|---|---|---|
| Integrations → Assistant | Public URL | `http://SERVER_IP:8787` (the speaker downloads the audio from it) |
| Voice → Speaker | Address | `SPEAKER_IP:6053` |
| Voice → Speaker | Wake word | one the device offers |
| Voice → Language and voice | Language and voice | the ones you want |

Press **Save changes** and reopen **Voice**: it must say **Connected** and list the wake words. The server must reach port 6053 on the speaker, and the speaker port 8787 on the server.

A speaker that already has a key, for example one added to Home Assistant, will be refused: reset it or flash it without a key.

## Several speakers, announcements and intercom

Add up to six speakers in **Voice** and give each the name of its room. Music, volume and timers act on the speaker you ask; a timer rings where it was set.

- **Announce:** "announce in the kitchen that dinner is ready", or "announce that we are leaving" for every room.
- **Intercom:** say "talk to the kitchen", then your message. The kitchen hears your own voice and its microphone opens for the answer, which comes back to you. It alternates until somebody stays silent or says "hang up". The microphone only opens after a message has been played aloud.

Not tried on real speakers yet. If a speaker cannot open its microphone by itself, answer with the wake word within a minute.

## Gmail

Use it as an ordinary mail server: server `imap.gmail.com`, IMAP port 993, SMTP port 465 and an [app password](https://myaccount.google.com/apppasswords) (it needs 2-step verification). Sending goes to `smtp.gmail.com` by itself. Not tried with a real Gmail account.

## Google Calendar and Tasks

1. In [console.cloud.google.com](https://console.cloud.google.com) create a project and enable the **Google Calendar API** and the **Google Tasks API**.
2. Set up the consent screen as *External* and **publish it ("In production")**: while in "Testing", Google ends the session every 7 days.
3. Create an OAuth client of type **Desktop app**, and paste its Client ID and secret in **Integrations → Google**.
4. Press **Connect account** and allow access. Google warns that the app is not verified, because it is your own. The page it ends on does not load: paste its whole address back.

Calendar phrases then use your main Google calendar instead of Nextcloud's, and your to-do list is your default Google Tasks list (removing ticks the task). The shopping list stays the household's. Each user can connect their own account in **My account**. Not tried with a real Google account.

## Users

The administrator (the first account) adds people in **Voice → Users** with a first password; nobody can sign up by themselves. Each one signs in to the web and sets up their own things in **My account**: mail (of any provider), Nextcloud, Google, Spotify, ntfy topic, button pattern and password. To have your own as administrator, add a user with your own username.

Under the users, **Who can use what** sets each integration once they are configured:

- **Mail, Nextcloud, Google, Spotify:** each user their own account (default), one household account for all, or off. With a household mail account everybody reads the same inbox; sharing Nextcloud or Google does not share to-dos; a household Spotify account plays in one place at a time.
- **Home and server services:** on or off.
- **Per person:** untick anyone who must not use one, for example to keep the children away from Home Assistant. "Nobody signed in" is a speaker without a user: untick it too, or logging out gets around the rule. The administrator is never limited.

| | Administrator | Other users |
|---|---|---|
| Set up speakers, voice, household services, custom APIs | Yes | No |
| Use household services and custom APIs | Yes | Unless turned off |
| Chat and dashboard with their own lists, notes and reminders | Yes | Yes |
| Activity | Shared and their own | Their own, and what was said on the speakers without signing in |

On a speaker, you are whoever signed in there, else its default user, else nobody (shared things only):

- **By voice:** "I am Albert", and "log out" to end it. Anyone can say it.
- **By buttons:** a pattern of 4 to 12 short volume presses, for speakers that report them (TECHO5 does, from its code; not tried on a device).

Shopping list, timers, alarms, smart home and server services are the household's. Household mail and calendar (in **Integrations**) are handed to a user only if you share them. Resetting somebody's password disconnects their accounts. This keeps a family's things apart, but it does not protect them from whoever runs the server, and on a speaker anyone can claim a name. Use HTTPS (a reverse proxy) if people type their passwords over a network you do not trust.

## Phone calls (optional)

Calls need TECHO5 (the Echo Dot). The speaker places them itself with a SIP account: a VoIP provider (usually paid) or your own PBX. See TECHO5's [phone.md](https://github.com/HuskerMinion/techo5/blob/main/docs/phone.md). **Not suitable for emergencies.**

1. Fill in **Voice → SIP calls** (transport `tls` by default, or `tcp`, `udp`) and save.
2. Press **Send SIP account to speaker**. To sign out, clear the username, save and send again.
3. "Call Mum", then "confirm". Numbers come from your Nextcloud contacts. The Spanish `+34` prefix is removed.

A short press of the action button answers and hangs up.

### Through your own mobile phone (draft, untested)

Instead of a provider, run Asterisk (separately) with `chan_mobile` and a Bluetooth adapter; the phones pair with it and the speaker is one of its SIP extensions (`udp` transport and "Phone without encryption" on the speaker, so calls are unencrypted). A phone connected by USB cannot pass call audio.

The assistant dials `*1number` for "with my phone", `*2number` for "with the server phone", and the bare number otherwise. In `extensions.conf` (`mine` and `server` are the names in `chan_mobile.conf`):

```
[echo]
exten => _*1X.,1,Dial(Mobile/mine/${EXTEN:2},45)
exten => _*2X.,1,Dial(Mobile/server/${EXTEN:2},45)
exten => _X.,1,Dial(Mobile/mine/${EXTEN},45)
 same => n,GotoIf($["${DIALSTATUS}" = "CHANUNAVAIL"]?srv)
 same => n,Hangup()
 same => n(srv),Dial(Mobile/server/${EXTEN},45)
```

With two phones you can set **Voice → SIP calls → Which phone to call with** to *Ask*.

## Buttons

For speakers that report button holds, such as the Echo Dot with TECHO5.

| Gesture (hold 1 s) | Idle | Something pending |
|---|---|---|
| Action | a phrase (default "daily briefing") | cancel |
| Volume up | a phrase of your choice | confirm |
| Volume down | a phrase of your choice | cancel |

Holding volume also changes the volume. If you keep holding action, TECHO5 may start Bluetooth pairing. **Action + volume down for 10 seconds erases the Echo.**

## Security and privacy

- Downloading, calling, deleting reminders, notes or list items, and non-`GET` custom APIs need a confirmation that is single use and expires after 2 minutes. Sending email and `DELETE` requests can only be confirmed on your phone (needs ntfy and the Public URL).
- Home Assistant control never touches locks, alarms, doors or blinds. Plugs do switch without confirmation: check what is connected to them.
- In AI mode, after reading third-party content (mail, news, files, service replies) the model cannot use any more tools in that request.
- Settings, user, state and activity log are encrypted with AES-256-GCM. Without `master.key` nothing can be recovered; do not back it up together with the data. Anyone with both can decrypt it.
- One user, a password of 12 characters or more, 12-hour sessions and a 15-minute lock after 5 failures.
- **The web UI is plain HTTP.** Use it on a trusted LAN or behind HTTPS (for example `tailscale serve`). Never expose it to the internet.
- Spoken replies travel over your LAN at random URLs that expire after 5 minutes.
- What leaves your network: the voice model downloads from Hugging Face; the place you ask the weather for goes to [Open-Meteo](https://open-meteo.com); the name of a radio station you ask for goes to [Radio Browser](https://www.radio-browser.info), unless it is one of yours; and whatever services, feeds and APIs you configure.

## Development

```bash
npm ci && npm test
MASTER_KEY=$(openssl rand -hex 32) DATA_DIR=./data npm start
```

Without `EMBEDDED_VOICE=true` Whisper and Piper do not start: set their addresses on the web if you want voice. A new `MASTER_KEY` makes the previous `data/` unreadable.

Environment-only variables: `PORT`, `TZ`, `DATA_DIR`, `MASTER_KEY_FILE` or `MASTER_KEY`, `WHISPER_MODEL` (default `small-int8`; `base-int8` uses less memory), `PIPER_VOICE` (initial voice) and `MODELS_DIR`.

```
src/server.js     HTTP, sessions and startup
src/agent.js      model loop and tools
src/commands/     fixed commands: one file per language
src/i18n.js       every sentence the assistant says
src/confirm.js    confirmations
src/tools/        one integration per file
src/voice/        ESPHome satellite, Wyoming and voice detection
src/web/          web UI
test/             tests (node --test)
```

## Roadmap

Help is welcome on any of these:

- [ ] Verify it on real speakers: Echo Dot 5 and other ESPHome satellites
- [ ] Test every integration against real services
- [ ] Verify phone calls through Asterisk and `chan_mobile`
- [ ] Try alarms, radio and music on a real speaker
- [ ] More languages
- [ ] Proton Calendar and Wazuh
- [ ] HTTPS out of the box

## Contributing

You do not need a speaker to contribute: the web chat runs every command by text. Read [CONTRIBUTING.md](CONTRIBUTING.md), or just [open an issue](https://github.com/AlbertAmat/artemis-assistant/issues/new/choose) with a phrase it did not understand.

## Built with

[TECHO5](https://github.com/HuskerMinion/techo5) and [firebreak](https://github.com/Gamer92000/firebreak), which free the Echo Dot; [ESPHome](https://esphome.io); [faster-whisper](https://github.com/SYSTRAN/faster-whisper) and [Piper](https://github.com/OHF-Voice/piper1-gpl) through [Wyoming](https://github.com/rhasspy/wyoming); [aioesphomeapi](https://github.com/esphome/aioesphomeapi); [ImapFlow and Nodemailer](https://nodemailer.com).

## License

[MIT](LICENSE). The Docker image also bundles third-party software under its own licenses; in particular Piper is GPL-3.0-or-later.

## Disclaimer

Not affiliated with or endorsed by Amazon, TECHO5 or any service named here. "Echo" and "Alexa" are Amazon trademarks.
