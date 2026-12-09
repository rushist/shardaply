import { hashCloudPassword } from '../src/lib/cloudAuth';

async function main() {
  let password = process.env.ERP_PASSWORD_TO_HASH;
  delete process.env.ERP_PASSWORD_TO_HASH;
  if (password === undefined) {
    if (process.stdin.isTTY) throw new Error('Provide the password through stdin or ERP_PASSWORD_TO_HASH. Passwords are not accepted as command-line arguments.');
    process.stdin.setEncoding('utf8');
    let input = '';
    for await (const chunk of process.stdin) {
      input += String(chunk);
      if (input.length > 1026) throw new Error('The password is too long.');
    }
    password = input.replace(/\r?\n$/, '');
  }
  const encoded = await hashCloudPassword(password);
  password = '';
  process.stdout.write(`${encoded}\n`);
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'Could not generate a password hash.'}\n`);
  process.exitCode = 1;
});
