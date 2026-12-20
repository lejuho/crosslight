// Prepare a preprod wallet: make one (--new), print its addresses, sync, wait for faucet tNIGHT,
// register the NIGHT for DUST generation and wait until there is enough DUST to pay fees.
//
//   npm run wallet -- --new    # once: writes MIDNIGHT_SEED and PRIVATE_STATE_PASSWORD to .env
//   npm run wallet             # sync, then wait for NIGHT and DUST (safe to re-run)
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as Rx from 'rxjs';
import { MidnightWalletProvider, syncWallet, waitForNightThenDust, walletSecretFromEnv } from './lib/wallet.js';
import { envConfiguration, logger, preprodConfig, shieldedAddress } from './lib/network.js';

const ENV = fileURLToPath(new URL('../.env', import.meta.url));

if (process.argv.includes('--new')) {
  const current = existsSync(ENV) ? readFileSync(ENV, 'utf8') : '';
  if (/^MIDNIGHT_(SEED|MNEMONIC)=/m.test(current)) {
    console.error('.env already has a wallet; not overwriting it.');
    process.exit(1);
  }
  appendFileSync(ENV, `${current && !current.endsWith('\n') ? '\n' : ''}# preprod test wallet (never commit)\n` +
    `MIDNIGHT_SEED=${randomBytes(32).toString('hex')}\n` +
    `PRIVATE_STATE_PASSWORD=Cl-${randomBytes(18).toString('base64url')}!\n` +
    `# Ethereum TEST key for the preprod claim demo (holds nothing; never reuse)\n` +
    `ETH_PRIVATE_KEY=0x${randomBytes(32).toString('hex')}\n`, { mode: 0o600 });
  process.loadEnvFile(ENV);
  console.log('New wallet seed written to .env.');
}

const config = preprodConfig();
const env = envConfiguration(config);
const wallet = await MidnightWalletProvider.build(logger, env, walletSecretFromEnv());
console.log(`\nunshielded address (faucet): ${String(wallet.unshieldedKeystore.getBech32Address())}`);
console.log(`shielded address (payouts):  ${shieldedAddress(wallet, config.networkId)}`);
console.log(`shielded coin public key:    ${wallet.getCoinPublicKey()}`);
console.log(`faucet: ${config.faucet}\n`);

await wallet.start();
await syncWallet(logger, wallet.wallet, Number(process.env['MIDNIGHT_SYNC_TIMEOUT_MS'] ?? 4 * 60 * 60_000));
await waitForNightThenDust(logger, wallet.wallet, wallet.unshieldedKeystore, env, config.faucet, { label: 'crosslight' });
const s = await Rx.firstValueFrom(wallet.wallet.state());
console.log('unshielded balances:', s.unshielded.balances);
console.log('DUST (specks):', s.dust.balance(new Date()).toString());
await wallet.stop();
process.exit(0);
