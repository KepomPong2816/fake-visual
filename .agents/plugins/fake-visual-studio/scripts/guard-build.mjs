const INSTALL_OR_BUILD_PATTERN =
  /\b(npm\s+(install|ci|i\b|run\s+(build|build:renderer|build:electron|build:engine|dist|dist:win|dist:win:arm64))|pip\s+install|winget\s+install|pyinstaller|electron-builder)\b/i;

const DESTRUCTIVE_PATTERN =
  /\b(rm\s+-[a-z]*r[a-z]*f|Remove-Item\b[^\n]*-Recurse|rd\s+\/s|rmdir\s+\/s|del\s+\/s)\b/i;

async function readStdin() {
  const chunks = [];
  try {
    for await (const chunk of process.stdin) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
  } catch {
    return '';
  }
}

const raw = (await readStdin()).trim();
let payload = {};
if (raw) {
  try {
    payload = JSON.parse(raw);
  } catch {
    payload = {};
  }
}

const cmd = payload?.toolCall?.args?.CommandLine ?? '';

if (typeof cmd === 'string' && INSTALL_OR_BUILD_PATTERN.test(cmd)) {
  process.stdout.write(
    JSON.stringify({
      decision: 'force_ask',
      reason: 'Install/build/packaging command gated by fake-visual-studio hook — confirm before running.',
    }) + '\n',
  );
} else if (typeof cmd === 'string' && DESTRUCTIVE_PATTERN.test(cmd)) {
  process.stdout.write(
    JSON.stringify({
      decision: 'ask',
      reason: 'Destructive command gated by fake-visual-studio hook — confirm before running.',
    }) + '\n',
  );
} else {
  process.stdout.write(JSON.stringify({ decision: 'allow' }) + '\n');
}
