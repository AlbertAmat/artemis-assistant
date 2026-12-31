# Echo Dot 5 with TECHO5

How to turn an Echo Dot 5th generation into a speaker for [Artemis Assistant](../README.md), without Fire OS. This is one option: [any ESPHome voice satellite](../README.md#connect-a-speaker) works the same way.

> **Warning: this can brick your Echo.** The steps were checked against TECHO5's code (30 December 2026, version `dot-v1.0.120`) but **not tried on a real Echo** with this assistant. TECHO5 is third-party software that has not been fully audited here. Some low-level Amazon boot code remains. Follow them at your own risk.

The assistant connects straight to the Echo and gives it **its own encryption key**, so the Echo must arrive **without one**. That is why it is installed with `--for-someone-else`.

## 1. What you need

- An Echo Dot 5 and its charger (it powers the whole process). Check the model: **without clock** C2N6L4 (`cannoli`) or **with clock** C4E8S3 (`cheesecake`, far less tested).
- A Linux PC (for example Ubuntu) and a USB data cable, plugged straight into the PC, no hubs.
- Three soldered wires or a pogo-pin adapter on the USB pads under the rubber base: **D+, D- and GND**. Leave 5 V unconnected and covered. [Which pad is which](https://github.com/Gamer92000/firebreak/blob/main/docs/cannoli.md#connect-usb). With `FLEX SIDE` up, in the 3×3 grid: **GND** is the centre, **D-** right below it and **D+** bottom left. **Cover the pad right of the centre**: on the clock model it carries 12 V. Solder with the Echo unplugged.
- The assistant already installed and running.

**Do not connect the Echo to Wi-Fi before installing:** Amazon could update it. Do not unplug anything while it is being written.

## 2. Prepare the PC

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

## 3. Unlock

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

## 4. Install TECHO5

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

## 5. Always boot TECHO5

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

## 6. Connect it to Wi-Fi

1. Turn it on. The ring breathes orange.
2. After 45 seconds it blinks teal: press any button.
3. Open [improv-wifi.com](https://www.improv-wifi.com) with Chrome on a computer with Bluetooth, pick the Echo and send it your network.
4. Find its IP on your router and reserve it.

Do not add it to Home Assistant: that would give it another key. Do step 7 right away: while it has no key, the first device on your network to connect can set one. The orange ring goes out when the assistant connects.

## 7. Link it to the assistant

| Where | Field | Value |
|---|---|---|
| Integrations → Assistant | Public URL | `http://SERVER_IP:8787` (the Echo downloads the audio from it) |
| Voice → Speaker | Address | `ECHO_IP:6053` |
| Voice → Speaker | Wake word | Okay Nabu, Hey Jarvis, Computer… |
| Voice → Language and voice | Language and voice | the ones you want |

Press **Save changes** and reopen **Voice**: it must say **Connected** and list the wake words. The server must reach port 6053 on the Echo, and the Echo port 8787 on the server.

## 8. Try it

Say "Okay Nabu, what time is it?". What it heard and answered shows up under **Activity**.

- To answer a question or confirmation you do not need the wake word again.
- Do not pick the wake word "Alexa (Amazon's engine)".

## If it does not connect

- **Offline with a key error:** the Echo already has another key. Reset it (step 5) and repeat from step 6.
- **You changed `master.key` or deleted `/data`:** the assistant lost the Echo's key. Do the same.
- **It connects but does not speak:** check the Public URL and that the Echo can reach it.

## Removing Fire OS (optional)

Once everything works you can follow **TECHO5 only** in [cannoli-details.md](https://github.com/HuskerMinion/techo5-dot/blob/main/docs/cannoli-details.md). There is no way back.
