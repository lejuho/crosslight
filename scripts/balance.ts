// Sync a preprod wallet and print its keys and balances. Unlike `npm run wallet` it never waits for
// funds, so it also works for a recipient-only wallet that holds no NIGHT.
//
//   npm run balance                                   # the MIDNIGHT_SEED wallet
//   MIDNIGHT_SEED=<64 hex> npm run balance             # any other wallet (env beats .env)
import * as Rx from 'rxjs';
import { openWallet, preprodConfig, shieldedAddress } from './lib/network.js';

const config = preprodConfig();
const wallet = await openWallet(config);
const s = await Rx.firstValueFrom(wallet.wallet.state());
const plain = (m: Record<string, bigint>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.toString()]));
console.log(JSON.stringify({
  shieldedAddress: shieldedAddress(wallet, config.networkId),
  coinPublicKey: wallet.getCoinPublicKey(),
  shielded: plain(s.shielded.balances),
  unshielded: plain(s.unshielded.balances),
  dustSpecks: s.dust.balance(new Date()).toString(),
}, null, 2));
await wallet.stop();
process.exit(0);
