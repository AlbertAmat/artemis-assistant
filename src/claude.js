// Optional: asks Claude about sentences the fixed commands did not understand, through the user's
// own Claude Code or through the Claude API. Either way Claude only chooses what to do: it never
// gets a result back, and this code runs the chosen action.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {
    actions: { type: 'array', maxItems: 3, items: { type: 'object', properties: { tool: { type: 'string' }, args: { type: 'object' } }, required: ['tool', 'args'] } },
    answer: { type: 'string' },
  },
  required: ['actions', 'answer'],
};

/** Where Claude Code lives: installed by the user in the data volume, or on the PATH. */
export function claudeLocation(env = process.env) {
  const dir = env.DATA_DIR || '/data';
  const installed = join(dir, 'claude', 'node_modules', '.bin', 'claude');
  const inData = existsSync(installed);
  return { bin: inData ? installed : 'claude', home: inData ? join(dir, 'claude-home') : env.HOME };
}

/** Installs Claude Code into the data volume when the owner asks for it; the image does not ship it. */
export function installClaude(env = process.env, { start = spawn, log = console } = {}) {
  const dir = env.DATA_DIR || '/data';
  if (env.INSTALL_CLAUDE !== 'true' || existsSync(join(dir, 'claude', 'node_modules', '.bin', 'claude'))) return false;
  log.log('Installing Claude Code...');
  const child = start('npm', ['install', '--prefix', join(dir, 'claude'), '--no-audit', '--no-fund', '@anthropic-ai/claude-code'],
    { cwd: '/tmp', env: { PATH: env.PATH, HOME: '/tmp' }, stdio: 'inherit' });
  child.on('error', (err) => log.error(`Claude Code: ${err.message}`));
  child.on('close', (code) => log.log(code ? 'Claude Code could not be installed.' : 'Claude Code installed. Open the container console, run "claude" and use /login.'));
  return true;
}

export function askClaude({ system, text, model, tools = [], start = spawn, location = claudeLocation(), timeoutMs = 60000 }) {
  // Claude Code gets no tools: the actions are described as data and come back as data.
  const prompt = `${system}
You have no tools to call and must not try. The actions below are only a catalog: write the chosen ones in "actions" and the program runs them. If none fits, leave "actions" empty and reply in "answer".
Catalog, one JSON per line:
${tools.map(({ name, description, parameters }) => JSON.stringify({ name, description, parameters })).join('\n')}`;
  const args = ['-p', '--output-format', 'json', '--json-schema', JSON.stringify(SCHEMA), '--system-prompt', prompt, '--model', model,
    '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence'];
  return new Promise((resolve, reject) => {
    // Without a shell, and without the master key or any other secret in the environment.
    const { PATH, CLAUDE_CONFIG_DIR } = process.env;
    const child = start(location.bin, args, { cwd: '/tmp', env: { PATH, HOME: location.home, ...(CLAUDE_CONFIG_DIR && { CLAUDE_CONFIG_DIR }) }, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', () => {});
    child.on('error', (err) => { clearTimeout(timer); reject(new Error(err.code === 'ENOENT' ? 'Claude Code is not installed' : err.message)); });
    child.on('close', () => {
      clearTimeout(timer);
      try {
        const reply = JSON.parse(out);
        if (reply.is_error) return reject(new Error(String(reply.result ?? 'Claude Code failed').slice(0, 200)));
        const data = reply.structured_output ?? JSON.parse(reply.result);
        resolve({ actions: Array.isArray(data.actions) ? data.actions.slice(0, 3) : [], answer: String(data.answer ?? '') });
      } catch { reject(new Error('Claude Code did not answer')); }
    });
    child.stdin.on('error', () => {});
    child.stdin.end(text);
  });
}

const API_MODELS = { haiku: 'claude-haiku-5-5', sonnet: 'claude-sonnet-5-6', opus: 'claude-opus-5-6' };

/** The same question through the Messages API, billed to the key's account. */
export async function askClaudeApi({ system, text, model, tools = [], apiKey, fetchFn = fetch }) {
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is missing');
  const res = await fetchFn('https://api.anthropic.com/v1/messages', {
    // The key never follows a redirect.
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60000),
    headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: API_MODELS[model] ?? model, max_tokens: 4000,
      system: `${system}\nCall the tools that do what is asked. You will not see their results. If none fits, reply in text.`,
      tools: tools.map(({ name, description, parameters }) => ({ name, description, input_schema: parameters })),
      messages: [{ role: 'user', content: text }],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Claude API: ${data.error?.message ?? `HTTP ${res.status}`}`.slice(0, 200));
  // A cut or refused reply must not run half an order.
  if (data.stop_reason === 'max_tokens' || data.stop_reason === 'refusal') return { actions: [], answer: '' };
  const blocks = data.content ?? [];
  return {
    actions: blocks.filter((b) => b.type === 'tool_use').slice(0, 3).map((b) => ({ tool: b.name, args: b.input })),
    answer: blocks.filter((b) => b.type === 'text').map((b) => b.text).join(' ').trim(),
  };
}
