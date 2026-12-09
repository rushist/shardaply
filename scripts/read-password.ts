/** Read secrets without putting them in command arguments or terminal output. */
export async function readPassword(prompt: string): Promise<string> {
  if (!process.stdin.isTTY) {
    process.stdin.setEncoding('utf8');
    let input = '';
    for await (const chunk of process.stdin) {
      input += String(chunk);
      if (input.length > 1026) throw new Error('Password is too long.');
    }
    return input.replace(/\r?\n$/, '');
  }
  process.stderr.write(prompt);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding('utf8');
  return new Promise((resolve, reject) => {
    let value = '';
    const finish = (error?: Error) => {
      process.stdin.removeListener('data', input);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stderr.write('\n');
      if (error) reject(error); else resolve(value);
    };
    const input = (chunk: string) => {
      for (const character of chunk) {
        if (character === '\u0003') { finish(new Error('Cancelled.')); return; }
        if (character === '\r' || character === '\n') { finish(); return; }
        if (character === '\u007f' || character === '\b') { value = value.slice(0, -1); continue; }
        if (character >= ' ') value += character;
        if (value.length > 1024) { finish(new Error('Password is too long.')); return; }
      }
    };
    process.stdin.on('data', input);
  });
}
