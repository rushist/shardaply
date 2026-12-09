import { loadEnvConfig } from '@next/env';
import { readPassword } from './read-password';
import prisma from '../src/lib/prisma';
import { hashCloudPassword, isCloudMode } from '../src/lib/cloudAuth';

async function main() {
  loadEnvConfig(process.cwd());
  if (isCloudMode()) throw new Error('Configure cloud credentials through ERP_CLOUD_PASSWORD_HASH. This command is for the office laptop.');
  const args = process.argv.slice(2);
  const username = (args.includes('--username') ? args[args.indexOf('--username') + 1] : args.find(arg => !arg.startsWith('-') && arg !== 'reset'))?.trim();
  const reset = args.includes('--reset') || args.includes('reset');
  if (!username || username.startsWith('--')) throw new Error('Use npm run auth:account -- YOUR_USERNAME reset');
  const password = await readPassword('New password (at least 12 characters; hidden): ');
  if (password.length < 12) throw new Error('Use at least 12 characters.');
  if (process.stdin.isTTY && password !== await readPassword('Confirm password (hidden): ')) throw new Error('Passwords do not match.');
  const encoded = await hashCloudPassword(password);
  await prisma.$transaction(async tx => {
    if (await tx.user.count() && !reset) throw new Error('Accounts already exist. Use npm run auth:account -- YOUR_USERNAME reset for local administrator recovery.');
    const existing = await tx.user.findUnique({ where: { username } });
    if (existing) await tx.user.update({ where: { id: existing.id }, data: { password: encoded, status: 'Active' } });
    else await tx.user.create({ data: { username, password: encoded, name: username, role: 'Super Admin', status: 'Active' } });
  });
  process.stdout.write('Local account configured. Sign in with your chosen password.\n');
}
void main().catch(error => { process.stderr.write(`${error instanceof Error ? error.message : 'Account setup failed.'}\n`); process.exitCode = 1; }).finally(() => prisma.$disconnect());
