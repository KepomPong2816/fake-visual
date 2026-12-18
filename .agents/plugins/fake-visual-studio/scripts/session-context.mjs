import fs from 'node:fs';

try {
  fs.readFileSync(0, 'utf8');
} catch {
  // Ignore stdin read issues on empty input
}

process.stdout.write(
  JSON.stringify({
    injectSteps: [
      {
        systemMessage: {
          systemMessage:
            'Fake Visual Studio plugin active: follow plan-before-build approval, Windows x64+ARM64 targets, and Monitor-OFF default.',
        },
      },
    ],
  }) + '\n',
);
