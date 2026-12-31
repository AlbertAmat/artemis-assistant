// First-run guide, for whatever speaker there is. It keeps the step, because preparing one can take a while.
import { el, $, request } from './app.js';

const p = (textContent, className = '') => el('p', { textContent, className });
const warn = (textContent) => p(textContent, 'warn');
const list = (...items) => el('ol', {}, ...items.map((textContent) => el('li', { textContent })));
const code = (textContent) => el('pre', { textContent });
const link = (textContent, href) => el('p', {}, el('a', { textContent, href, target: '_blank', rel: 'noopener noreferrer' }));

let step = 0, fields = new Map(), reload, voices = {}, words = [];
let path = 'none';

// The steps each kind of speaker goes through, between the welcome and the basics.
const PATHS = {
  esphome: ['esphome', 'link'],
  echodot: ['before', 'solder', 'pc', 'unlock', 'install', 'boot', 'wifi', 'link'],
  techo: ['techo', 'wifi', 'link'],
  none: [],
};
const route = () => ['start', ...PATHS[path], 'basics', 'done'].map((id) => STEPS.find((s) => s.id === id));

function choose(kind) {
  path = kind;
  localStorage.setItem('tourPath', kind);
  step = 1;
  draw();
}

const input = (key, label, placeholder, fallback = '') => el('label', {}, label,
  el('input', { name: key, value: fields.get(key)?.value || fallback, placeholder, autocomplete: 'off', spellcheck: false }));
const choice = (key, label, options) => {
  const node = el('select', { name: key }, ...options.map(([value, textContent]) => el('option', { value, textContent })));
  const value = fields.get(key)?.value ?? '';
  // A value set elsewhere must survive the save.
  if (!options.some(([v]) => v === value)) node.append(el('option', { value, textContent: value }));
  node.value = value;
  return el('label', {}, label, node);
};

/** Saves only what this step shows. */
async function save() {
  const values = Object.fromEntries(new FormData($('tourForm')));
  if (!Object.keys(values).length) return;
  await request('/api/settings', values);
  await readFields();
  await reload();
}

const readFields = async () => { fields = new Map((await request('/api/settings')).map((f) => [f.key, f])); };

// Each step: title and content. `agree` must be ticked to go on; `saves` writes its fields on Next.
const STEPS = [
  { id: 'start', title: 'Welcome', content: () => [
    p('This guide gets your assistant and its speaker working. You can close it and open it again from Integrations → Setup guide.'),
    p('Which speaker do you have?'),
    el('button', { type: 'button', textContent: 'An ESPHome voice speaker (ready-made or your own board)', onclick: () => choose('esphome') }),
    el('button', { type: 'button', className: 'ghost', textContent: 'An Echo Dot 5 that still runs Alexa', onclick: () => choose('echodot') }),
    el('button', { type: 'button', className: 'ghost', textContent: 'Another Amazon Echo, or one that already has TECHO5', onclick: () => choose('techo') }),
    el('button', { type: 'button', className: 'ghost', textContent: 'No speaker yet, just set up the assistant', onclick: () => choose('none') }),
  ] },
  { id: 'esphome', title: 'Prepare the speaker', content: () => [
    p('Any device that runs ESPHome as a voice assistant should work. It needs:'),
    list('The voice_assistant component, with a microphone and a speaker or media player.',
      'A wake word detected on the device (micro_wake_word), or a button.',
      'API encryption with no key set, so the assistant can give it its own:'),
    code('api:\n  encryption:'),
    p('Connect it to your Wi-Fi and reserve its IP address on your router. A device that already has a key, for example from Home Assistant, is refused: reset it or flash it again without one.'),
    link('ESPHome voice assistant', 'https://esphome.io/components/voice_assistant.html'),
  ] },
  { id: 'techo', title: 'Install TECHO5 on your Echo', content: () => [
    p('TECHO5 replaces Alexa on several Echo models (Dot 2nd to 5th generation, Echo, Echo Input, Echo Pop and Echo Show). Each one is installed differently: follow its guide for your model, then come back here.'),
    warn('Installing it can leave the Echo unusable. Install it "for someone else", so it has no key yet.'),
    link('TECHO5 for speakers (Dot, Echo, Input, Pop)', 'https://github.com/HuskerMinion/techo5-dot'),
    link('TECHO5 for screens (Echo Show, Spot)', 'https://github.com/HuskerMinion/techo5'),
  ] },
  { id: 'before', title: 'Before you start', agree: 'I understand that this can leave my Echo unusable', content: () => [
    warn('Installing TECHO5 can brick the Echo, and some steps cannot be undone. These steps were checked against its code but not tried on a real Echo with this assistant. TECHO5 is third-party software.'),
    warn('Do not connect the Echo to your Wi-Fi until TECHO5 is installed: Amazon could update it.'),
    p('You need:'),
    list('An Echo Dot 5: without clock (C2N6L4, "cannoli") or with clock (C4E8S3, "cheesecake", far less tested).',
      'Its charger, a Linux PC and a USB data cable plugged straight into the PC.',
      'A soldering iron and three thin wires, or a pogo-pin adapter.'),
  ] },
  { id: 'solder', title: 'Connect USB', content: () => [
    list('Unplug the Echo and remove the rubber base.',
      'Solder D+, D- and GND. With "FLEX SIDE" up, in the 3×3 grid of pads: GND is the centre, D- is right below it and D+ is bottom left.',
      'Leave 5 V unconnected. Cover the pad right of the centre: on the clock model it carries 12 V.'),
    link('Picture of the pads (firebreak guide)', 'https://github.com/Gamer92000/firebreak/blob/main/docs/cannoli.md#connect-usb'),
  ] },
  { id: 'pc', title: 'Prepare the PC', content: () => [
    p('Run this on the Linux PC:'),
    code(`sudo apt install git python3 curl adb fastboot libusb-1.0-0
curl -LsSf https://astral.sh/uv/install.sh | sh
. "$HOME/.local/bin/env"

git clone https://github.com/Gamer92000/firebreak
git clone https://github.com/HuskerMinion/techo5
git clone https://github.com/HuskerMinion/techo5-dot

sudo groupadd -f plugdev
sudo install -m 644 firebreak/contrib/73-cannoli.rules firebreak/contrib/73-cheesecake.rules /etc/udev/rules.d/
echo 'SUBSYSTEM=="tty", ATTRS{idVendor}=="1d6b", ATTRS{idProduct}=="0104", MODE="0660", GROUP="dialout", TAG+="uaccess", ENV{ID_MM_DEVICE_IGNORE}="1"' | sudo tee /etc/udev/rules.d/72-techo5.rules
sudo udevadm control --reload-rules && sudo udevadm trigger
sudo usermod -aG plugdev,dialout "$USER"`),
    p('Log out and back in. Then download techo5-cannoli-rootfs-<version>.tar.gz into the folder that holds the three projects (same file for both models).'),
    link('Latest TECHO5 release', 'https://github.com/HuskerMinion/techo5-dot/releases/latest'),
  ] },
  { id: 'unlock', title: 'Unlock', content: () => [
    code('cd firebreak\nuv run firebreak unlock --device cannoli    # with clock: --device cheesecake'),
    p('Do what it asks, then check:'),
    code('adb devices\nexport DOT_SERIAL=$(adb get-serialno)\nadb shell getprop ro.build.lab126.build    # must be 8349 or 8888'),
    warn('Without clock, on an old Fire OS, it offers to upgrade to 8349. It is required and cannot be undone. With clock and another number, follow the firebreak guide first.'),
    link('Restore stock first (clock model)', 'https://github.com/Gamer92000/firebreak/blob/main/docs/cheesecake.md#restore-stock'),
  ] },
  { id: 'install', title: 'Install TECHO5', content: () => [
    p('First a dry run, which writes nothing. Replace <version> with the file you downloaded:'),
    code('cd ../techo5-dot\npython3 ../techo5/tools/fetch-inputs.py --device dot --dot . --out inputs\npython3 tools/install-cannoli.py --serial $DOT_SERIAL --rootfs ../techo5-cannoli-rootfs-<version>.tar.gz --for-someone-else --dry-run'),
    p('The "cannoli_hwfixup.ko:" line must say it matches the kernel. Then run it for real:'),
    code('python3 tools/install-cannoli.py --serial $DOT_SERIAL --rootfs ../techo5-cannoli-rootfs-<version>.tar.gz --for-someone-else'),
    p('When it finishes: unplug, hold volume up, plug in and keep holding about 10 seconds. "address none yet" is normal. Keep the backups folder.'),
    warn('Keep --for-someone-else: the Echo must arrive without a key so the assistant can set its own.'),
  ] },
  { id: 'boot', title: 'Always start TECHO5', content: () => [
    p('So far, starting with no button pressed still runs Fire OS. Unplug and plug again pressing nothing.'),
    p('Only without clock, test first. Run it twice, after starting with no button and after starting with volume up:'),
    code('python3 tools/cannoli-boot-default.py --serial $DOT_SERIAL probe'),
    warn('It must say "would boot TECHO5" with no button and "would boot Fire OS" with volume up. Otherwise stop here.'),
    p('Then, from Fire OS (no button), on both models:'),
    code('python3 tools/cannoli-boot-default.py --serial $DOT_SERIAL techo5 --reboot'),
    p('It asks you to type WRITE. Do not unplug while it writes.'),
  ] },
  { id: 'wifi', title: 'Connect the speaker to Wi-Fi', content: () => [
    list('Turn it on. The ring breathes orange.', 'After 45 seconds it blinks teal: press any button.',
      'With Chrome on a computer with Bluetooth, open Improv, pick the Echo and send it your network.',
      'Find its IP address on your router and reserve it.'),
    link('improv-wifi.com', 'https://www.improv-wifi.com'),
    warn('Do not add it to Home Assistant: that gives it another key. Go on right away: while it has no key, any device on your network can set one.'),
    p('Already had TECHO5 with a key? Hold action and volume down for 10 seconds. It erases its key, Wi-Fi and settings for good.'),
  ] },
  { id: 'link', title: 'Link the speaker', saves: true, content: () => [
    input('PUBLIC_URL', 'Address of this server (the speaker downloads the audio from it)', 'http://192.168.1.10:8787', /\/\/(localhost|127\.)/.test(location.origin) ? '' : location.origin),
    input('ECHO_NAME', 'Name (the room it is in)', 'Kitchen'),
    input('ECHO_ADDRESS', 'Speaker address', '192.168.1.20:6053'),
    p('More speakers can be added later in Voice.', 'muted'),
    choice('WAKE_WORD', 'Wake word (the speaker lists its own once connected)', [['', 'Default'], ...words.map((w) => [w.id, w.name])]),
    el('button', { type: 'button', className: 'ghost', textContent: 'Save and check the connection', onclick: async () => {
      try {
        await save();
        $('tourMessage').textContent = 'Connecting...';
        let echo;
        for (let i = 0; i < 10 && !echo?.connected; i++) {
          await new Promise((resolve) => setTimeout(resolve, 1500));
          echo = await request('/api/echo');
        }
        $('tourMessage').textContent = echo.connected ? 'Connected.' : `Not connected yet. ${echo.error}`;
      } catch (err) { $('tourMessage').textContent = err.message; }
    } }),
  ] },
  { id: 'basics', title: 'The basics', saves: true, content: () => [
    choice('LANGUAGE_CODE', 'Language you speak', [['', 'Default'], ...Object.keys(voices).map((c) => [c, { es: 'Spanish', ca: 'Catalan', en: 'English' }[c] ?? c])]),
    input('TZ', 'Time zone', 'Europe/Madrid', Intl.DateTimeFormat().resolvedOptions().timeZone),
    input('WEATHER_LOCATION', 'Your town, for the weather', 'Girona'),
    choice('ASSISTANT_MODE', 'How it understands you', [['commands', 'Fixed commands (no AI, light on memory)'], ['', 'AI with Ollama (needs much more memory)'], ['claude', 'Fixed commands, then your Claude Code'], ['claude_api', 'Fixed commands, then the Claude API']]),
  ] },
  { id: 'done', title: 'Try it', content: () => [
    p('Say your wake word and then, for example:'),
    list('What time is it?', 'Set a 10 minute timer', 'Add milk to the shopping list', 'What is the weather tomorrow?'),
    p('No speaker? Type it in Chat. Everything else (Spotify, Nextcloud, your servers) is in Integrations.'),
  ] },
];

function go(id) {
  step = Math.max(0, route().findIndex((s) => s.id === id));
  draw();
}

function draw() {
  const steps = route();
  const current = steps[step];
  localStorage.setItem('tourStep', current.id);
  const next = el('button', { type: 'submit', textContent: step === steps.length - 1 ? 'Finish' : 'Next' });
  const agree = current.agree && el('input', { type: 'checkbox', onchange: (e) => { next.disabled = !e.target.checked; } });
  next.disabled = Boolean(agree);
  // The number of steps depends on the speaker, so it is unknown on the first one.
  $('tourStep').textContent = step ? `Step ${step + 1} of ${steps.length}` : '';
  $('tourTitle').textContent = current.title;
  $('tourMessage').textContent = '';
  $('tourBody').replaceChildren(...current.content(), ...(agree ? [el('label', { className: 'check' }, agree, current.agree)] : []));
  $('tourButtons').replaceChildren(
    el('button', { type: 'button', className: 'ghost', textContent: 'Close', onclick: () => $('tour').close() }),
    ...(step ? [el('button', { type: 'button', className: 'ghost', textContent: 'Back', onclick: () => { step--; draw(); } })] : []),
    ...(step ? [next] : []));
  $('tourBody').scrollTop = 0;
}

async function open() {
  await readFields();
  voices = await request('/api/voices');
  const found = (await request('/api/echo')).wakeWords;
  words = found.length ? found : [{ id: 'okay_nabu', name: 'Okay Nabu' }, { id: 'hey_jarvis', name: 'Hey Jarvis' }];
  const kind = localStorage.getItem('tourPath');
  path = Object.hasOwn(PATHS, kind) ? kind : 'none';
  const saved = localStorage.getItem('tourStep');
  go(saved === 'done' ? 'start' : saved);
  $('tour').showModal();
}

let wired = false;
// Not at load time: app.js imports this file, so its helpers do not exist yet then.
function wire() {
  if (wired) return;
  wired = true;
  $('tourForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (route()[step].agree && !$('tourBody').querySelector('input[type=checkbox]').checked) return;
    try {
      if (route()[step].saves) await save();
      if (step === route().length - 1) return $('tour').close();
      step++;
      draw();
    } catch (err) { $('tourMessage').textContent = err.message; }
  });
  // Closing it once is enough: it does not come back by itself.
  $('tour').addEventListener('close', () => { request('/api/tour', {}).catch(() => {}); });
}

/** Opens the guide: by itself only the first time, or always with `force`. */
export async function startTour(onSave, { force = false } = {}) {
  reload = onSave;
  wire();
  if ($('tour').open || (!force && (await request('/api/tour')).done)) return;
  await open();
}
