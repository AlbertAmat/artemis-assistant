<div align="center">

# Artemis Assistant

**Your Echo, without Alexa.**

An open-source, self-hosted voice assistant for the Echo Dot 5th generation running [TECHO5](https://github.com/HuskerMinion/techo5) instead of Fire OS.
One Docker container, **English, Spanish and Catalan**, no GPU and no AI model required.

[![Docker image](https://github.com/AlbertAmat/artemis-assistant/actions/workflows/docker.yml/badge.svg)](https://github.com/AlbertAmat/artemis-assistant/actions/workflows/docker.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node 20+](https://img.shields.io/badge/node-20%2B-339933)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

[Quick start](#quick-start) · [What you can say](#what-you-can-say) · [Integrations](#integrations) · [Set up the Echo](#set-up-the-echo) · [Roadmap](#roadmap) · [Contributing](CONTRIBUTING.md)

</div>

![Chat](docs/chat.png)

> **Project status: early.** The test suite passes and the container starts and understands commands in all three languages, but it has **not yet been tried with a real Echo** or against the real services. Expect rough edges, and please [report them](https://github.com/AlbertAmat/artemis-assistant/issues).

## Why

- **Your voice stays home.** Speech recognition (Whisper) and speech synthesis (Piper) run inside the container.
- **AI is optional.** Use fixed commands (instant, runs on modest hardware) or a local model through [Ollama](https://ollama.com).
- **It controls your stuff,** not someone's cloud: Home Assistant, Plex, Jellyfin, Nextcloud, your own HTTP APIs and more.
- **Dangerous actions are confirmed by code,** never by the model.

```mermaid
flowchart LR
  echo[Echo Dot with TECHO5] <-->|ESPHome API| app
  subgraph app[One container on your server]
    stt[Whisper] --> brain[Fixed commands or Ollama] --> tts[Piper]
  end
  brain <--> services[Your services]
  browser[Web UI] <--> app
```

You do not need an Echo to try it: the web chat does everything by text.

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

### Your own APIs

In **Integrations → Custom APIs → Add API**, add as many as you want:

- **Name** and **description** (in AI mode the description tells the model when to use it).
- **URL**. `{{something}}` is a parameter filled in on each request, never in the host name.
- **Method**. `GET` runs directly; `POST`, `PUT` and `PATCH` ask for confirmation; `DELETE` can only be confirmed on your phone.
- **Authentication**: none, bearer token, user and password, or a key in a header such as `X-Api-Key`.

Tokens are stored encrypted, are never sent back to the browser and only travel to the server they were saved for. Redirects are not followed. In fixed-command mode, say "run <name>" ("ejecuta", "executa").

### Notes on some services

- **Mail:** Proton Mail works through Proton Mail Bridge (paid plan). `MAIL_SELF_SIGNED=true` skips certificate verification.
- **Unraid:** use a read-only API key.
- **Backups:** call this at the end of your backup script:
  `curl -fsS -X POST -H "Authorization: Bearer HEARTBEAT_TOKEN" http://SERVER_IP:8787/heartbeat/borg`
- **Vaultisse:** the stats URL must return JSON, for example `{"users": 12}`.

## Set up the Echo

Echo Dot 5th generation with TECHO5, no Fire OS.

> **Warning: this can brick your Echo.** The steps were checked against TECHO5's code (30 December 2026, version `dot-v1.0.120`) but **not tried on a real Echo** with this assistant. TECHO5 is third-party software that has not been fully audited here. Some low-level Amazon boot code remains. Follow them at your own risk.

The assistant connects straight to the Echo and gives it **its own encryption key**, so the Echo must arrive **without one**. That is why it is installed with `--for-someone-else`.

### 1. What you need

- An Echo Dot 5 and its charger (it powers the whole process). Check the model: **without clock** C2N6L4 (`cannoli`) or **with clock** C4E8S3 (`cheesecake`, far less tested).
- A Linux PC (for example Ubuntu) and a USB data cable, plugged straight into the PC, no hubs.
- Three soldered wires or a pogo-pin adapter on the USB pads under the rubber base: **D+, D- and GND**. Leave 5 V unconnected and covered. [Which pad is which](https://github.com/Gamer92000/firebreak/blob/main/docs/cannoli.md#connect-usb). With `FLEX SIDE` up, in the 3×3 grid: **GND** is the centre, **D-** right below it and **D+** bottom left. **Cover the pad right of the centre**: on the clock model it carries 12 V. Solder with the Echo unplugged.
- The assistant already installed and running.

**Do not connect the Echo to Wi-Fi before installing:** Amazon could update it. Do not unplug anything while it is being written.

### 2. Prepare the PC

```bash
sudo apt install git python3 curl adb fastboot libusb-1.0-0
curl -LsSf https://astral.sh/uv/install.sh | sh
. "$HOME/.local/bin/env"

git clone https://github.com/Gamer92000/firebreak
git clone https://github.com/HuskerMinion/techo5
git clone https://github.com/HuskerMinion/techo5-dot

sudo groupadd -f plugdev
sudo install -m 644 firebreak/contrib/73-cannoli.rules firebreak/contrib/73-cheesecake.rules /etc/udev/rules.d/
echo 'SUBSYSTEM=="tty", ATTRS{idVendor}=="1d6b", ATTRS{idProduct}=="0104", MODE="0660", GROUP="dialout", TAG+="uaccess", ENV{ID_MM_DEVICE_IGNORE}="1"' | sudo tee /etc/udev/rules.d/72-techo5.rules
sudo udevadm control --reload-rules && sudo udevadm trigger
sudo usermod -aG plugdev,dialout "$USER"
```

Log out and back in. Download `techo5-cannoli-rootfs-<version>.tar.gz` from the [latest release](https://github.com/HuskerMinion/techo5-dot/releases/latest) into the folder that holds the three projects (same file for both models).

### 3. Unlock

```bash
cd firebreak
uv run firebreak unlock --device cannoli       # with clock: --device cheesecake
```

Do what it asks, then check:

```bash
adb devices
export DOT_SERIAL=$(adb get-serialno)
adb shell getprop ro.build.lab126.build        # must be 8349 or 8888
```

- Without clock, on an old Fire OS, it offers to upgrade to 8349. **This cannot be undone** and is required.
- With clock, if it is neither 8349 nor 8888, follow [the firebreak guide](https://github.com/Gamer92000/firebreak/blob/main/docs/cheesecake.md#restore-stock) first.

### 4. Install TECHO5

```bash
cd ../techo5-dot
python3 ../techo5/tools/fetch-inputs.py --device dot --dot . --out inputs

# dry run: writes nothing to the Echo
python3 tools/install-cannoli.py --serial $DOT_SERIAL --rootfs ../techo5-cannoli-rootfs-<version>.tar.gz --for-someone-else --dry-run
```

In the dry run, look for the `cannoli_hwfixup.ko:` line: it must say it matches the kernel. If all is well, run the same command without `--dry-run`:

```bash
python3 tools/install-cannoli.py --serial $DOT_SERIAL --rootfs ../techo5-cannoli-rootfs-<version>.tar.gz --for-someone-else
```

When it finishes: unplug the power, hold **volume up**, plug in and keep holding for about 10 seconds. `address none yet` is normal. Keep the `backups/` folder.

### 5. Always boot TECHO5

So far, booting with no button pressed starts Fire OS. Unplug and plug again **pressing nothing**.

Only without clock, test first (writes nothing). Run it twice, once after booting with no button and once with volume up:

```bash
python3 tools/cannoli-boot-default.py --serial $DOT_SERIAL probe
```

It must say `would boot TECHO5` with no button and `would boot Fire OS` with volume up. Otherwise stop here. If it matches, boot Fire OS (no button) and run, on both models:

```bash
python3 tools/cannoli-boot-default.py --serial $DOT_SERIAL techo5 --reboot
```

It asks you to type `WRITE`. Do not unplug while it writes.

Original guide: [install-cannoli.md](https://github.com/HuskerMinion/techo5-dot/blob/main/docs/install-cannoli.md). Skip its Home Assistant step.

**Already had TECHO5 with a key?** Hold **action + volume down for 10 seconds** ("Reset for someone else"). It erases the key, Wi-Fi, name, settings and SIP account, and cannot be undone.

### 6. Connect it to Wi-Fi

1. Turn it on. The ring breathes orange.
2. After 45 seconds it blinks teal: press any button.
3. Open [improv-wifi.com](https://www.improv-wifi.com) with Chrome on a computer with Bluetooth, pick the Echo and send it your network.
4. Find its IP on your router and reserve it.

Do not add it to Home Assistant: that would give it another key. Do step 7 right away: while it has no key, the first device on your network to connect can set one. The orange ring goes out when the assistant connects.

### 7. Link it to the assistant

| Where | Field | Value |
|---|---|---|
| Integrations → Assistant | Public URL | `http://SERVER_IP:8787` (the Echo downloads the audio from it) |
| Voice → Echo | Address | `ECHO_IP:6053` |
| Voice → Echo | Wake word | Okay Nabu, Hey Jarvis, Computer… |
| Voice → Language and voice | Language and voice | the ones you want |

Press **Save changes** and reopen **Voice**: it must say **Connected** and list the wake words. The server must reach port 6053 on the Echo, and the Echo port 8787 on the server.

### 8. Try it

Say "Okay Nabu, what time is it?". What it heard and answered shows up under **Activity**.

- To answer a question or confirmation you do not need the wake word again.
- Do not pick the wake word "Alexa (Amazon's engine)".

### If it does not connect

- **Offline with a key error:** the Echo already has another key. Reset it (step 5) and repeat from step 6.
- **You changed `master.key` or deleted `/data`:** the assistant lost the Echo's key. Do the same.
- **It connects but does not speak:** check the Public URL and that the Echo can reach it.

### Removing Fire OS (optional)

Once everything works you can follow **TECHO5 only** in [cannoli-details.md](https://github.com/HuskerMinion/techo5-dot/blob/main/docs/cannoli-details.md). There is no way back.

## Phone calls (optional)

The Echo places calls itself with a SIP account: a VoIP provider (usually paid) or your own PBX. See TECHO5's [phone.md](https://github.com/HuskerMinion/techo5/blob/main/docs/phone.md). **Not suitable for emergencies.**

1. Fill in **Voice → SIP calls** (transport `tls` by default, or `tcp`, `udp`) and save.
2. Press **Send SIP account to Echo**. To sign out, clear the username, save and send again.
3. "Call Mum", then "confirm". Numbers come from your Nextcloud contacts. The Spanish `+34` prefix is removed.

A short press of the action button answers and hangs up.

### Through your own mobile phone (draft, untested)

Instead of a provider, run Asterisk (separately) with `chan_mobile` and a Bluetooth adapter; the phones pair with it and the Echo is one of its SIP extensions (`udp` transport and "Phone without encryption" on the Echo, so calls are unencrypted). A phone connected by USB cannot pass call audio.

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

| Gesture (hold 1 s) | Idle | Something pending |
|---|---|---|
| Action | a phrase (default "daily briefing") | cancel |
| Volume up | a phrase of your choice | confirm |
| Volume down | a phrase of your choice | cancel |

Holding volume also changes the volume. If you keep holding action, TECHO5 may start Bluetooth pairing. **Action + volume down for 10 seconds erases the Echo.**

## Security and privacy

- Downloading, calling, deleting reminders and non-`GET` custom APIs need a confirmation that is single use and expires after 2 minutes. Sending email and `DELETE` requests can only be confirmed on your phone (needs ntfy and the Public URL).
- Home Assistant control never touches locks, alarms, doors or blinds. Plugs do switch without confirmation: check what is connected to them.
- In AI mode, after reading third-party content (mail, news, files, service replies) the model cannot use any more tools in that request.
- Settings, user, state and activity log are encrypted with AES-256-GCM. Without `master.key` nothing can be recovered; do not back it up together with the data. Anyone with both can decrypt it.
- One user, a password of 12 characters or more, 12-hour sessions and a 15-minute lock after 5 failures.
- **The web UI is plain HTTP.** Use it on a trusted LAN or behind HTTPS (for example `tailscale serve`). Never expose it to the internet.
- Echo audio replies travel over your LAN at random URLs that expire after 5 minutes.
- What leaves your network: the voice model downloads from Hugging Face, and whatever services, feeds and APIs you configure.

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

- [ ] Verify the whole setup on a real Echo Dot 5 (with and without clock)
- [ ] Test every integration against real services
- [ ] Verify phone calls through Asterisk and `chan_mobile`
- [ ] Music playback on the Echo
- [ ] More languages
- [ ] Proton Calendar and Wazuh
- [ ] HTTPS out of the box

## Contributing

You do not need an Echo to contribute: the web chat runs every command by text. Read [CONTRIBUTING.md](CONTRIBUTING.md), or just [open an issue](https://github.com/AlbertAmat/artemis-assistant/issues/new/choose) with a phrase it did not understand.

## Built with

[TECHO5](https://github.com/HuskerMinion/techo5) and [firebreak](https://github.com/Gamer92000/firebreak), which make the Echo yours; [faster-whisper](https://github.com/SYSTRAN/faster-whisper) and [Piper](https://github.com/OHF-Voice/piper1-gpl) through [Wyoming](https://github.com/rhasspy/wyoming); [aioesphomeapi](https://github.com/esphome/aioesphomeapi); [ImapFlow and Nodemailer](https://nodemailer.com).

## License

[MIT](LICENSE). The Docker image also bundles third-party software under its own licenses; in particular Piper is GPL-3.0-or-later.

## Disclaimer

Not affiliated with or endorsed by Amazon, TECHO5 or any service named here. "Echo" and "Alexa" are Amazon trademarks.
