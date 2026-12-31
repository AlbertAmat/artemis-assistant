import { spawn } from 'node:child_process';

/** Whisper and Piper inside the container: restarted if they crash or the language or voice changes. */
export function startEngines(env = process.env, log = console, { spawnFn = spawn, retryMs = 10000 } = {}) {
  const dir = env.MODELS_DIR || '/data/models';
  const common = ['--data-dir', dir, '--download-dir', dir];
  const childEnv = { PATH: env.PATH, HOME: '/data', HF_HOME: `${dir}/hf` }; // without the master key

  function engine(module) {
    let args, child, timer;
    const run = () => {
      timer = null;
      const running = args;
      child = spawnFn('python', ['-m', module, ...running], { stdio: 'inherit', env: childEnv });
      child.on('error', (err) => log.error(`${module}: ${err.message}`));
      child.on('close', () => {
        child = null;
        // Stopped to change it: restart at once. Crashed: wait before retrying.
        timer = setTimeout(run, args === running ? retryMs : 0);
      });
    };
    return (next) => {
      if (args && next.join(' ') === args.join(' ')) return;
      args = next;
      if (child) return child.kill();
      clearTimeout(timer);
      run();
    };
  }

  const whisper = engine('wyoming_faster_whisper');
  const piper = engine('wyoming_piper');
  return {
    update({ language, voice }) {
      whisper(['--uri', 'tcp://127.0.0.1:10300', '--model', env.WHISPER_MODEL || 'small-int8', '--language', language, ...common]);
      piper(['--uri', 'tcp://127.0.0.1:10200', '--voice', voice, ...common]);
    },
  };
}
