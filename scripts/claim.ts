// Claim on preprod from an Ethereum holder, paying the shielded reward to this wallet.
//
//   ETH_PRIVATE_KEY=0x... npm run claim            # sign here (test key only)
//   npm run claim -- --signature 0x...             # a signature made elsewhere (e.g. MetaMask)
//   npm run claim -- --recipient mn_shield-addr_…  # pay another wallet (default: this one)
//
// Another wallet must be named by its shielded address, not a bare coin public key: the payout coin is
// encrypted to the recipient's encryption public key, which only the address carries. Without it the
// coin could not be found by the recipient's wallet, and Midnight.js refuses to build the transaction.
//
// The holder signs EIP-712 Claim(bytes32 recipient) for the campaign domain in deployments/<network>.json.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { ethers } from 'ethers';
import { submitCallTx } from '@midnightntwrk/midnight-js-contracts';
// @ts-ignore plain JS SDK
import { Snapshot, CLAIM_TYPES, claimInputs } from '../sdk/index.mjs';
import {
  PRIVATE_STATE_ID, buildProviders, compiledClaim, deploymentFile, logger, openWallet, parseShieldedAddress, preprodConfig,
} from './lib/network.js';

const argv = process.argv.slice(2);
const opt = (name: string) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : undefined; };

const config = preprodConfig();
const depFile = deploymentFile(config.networkId);
const dep = JSON.parse(readFileSync(depFile, 'utf8'));
const addresses = readFileSync(resolve(dirname(depFile), dep.snapshot.file), 'utf8')
  .split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);
const snapshot = await Snapshot.build(addresses);
if (snapshot.root().field.toString() !== dep.snapshot.root) throw new Error('address file no longer matches the deployed snapshot root');

const wallet = await openWallet(config);
const recipientArg = opt('recipient');
// Coin public key -> encryption public key, for a recipient that is not this wallet.
const encKeys = new Map<string, string>();
let recipientHex = String(wallet.getCoinPublicKey());
if (recipientArg) {
  if (!recipientArg.startsWith('mn_')) throw new Error('--recipient takes a shielded address (mn_shield-addr_…), which carries the encryption key the payout needs');
  const r = parseShieldedAddress(recipientArg, config.networkId);
  recipientHex = r.coinPublicKey;
  encKeys.set(r.coinPublicKey, r.encryptionPublicKey);
}
const recipient = ethers.getBytes('0x' + recipientHex);

let signature = opt('signature');
if (!signature) {
  const key = process.env['ETH_PRIVATE_KEY'];
  if (!key) throw new Error('give --signature, or ETH_PRIVATE_KEY (test key) in .env');
  signature = await new ethers.Wallet(key).signTypedData(dep.campaign.domain, CLAIM_TYPES, { recipient: ethers.hexlify(recipient) });
}
const inp = claimInputs(dep.campaign.domain, recipient, signature);
logger.info(`claiming for a holder in a ${addresses.length}-address snapshot; recipient ${ethers.hexlify(recipient)}`);

const providers = buildProviders(wallet, config);
const t = Date.now();
try {
  const res = await submitCallTx(providers as any, {
    compiledContract: compiledClaim(snapshot),
    contractAddress: dep.contractAddress,
    privateStateId: PRIVATE_STATE_ID,
    circuitId: 'claim',
    args: [inp.recipient, inp.sig, inp.pk],
    additionalCoinEncPublicKeyMappings: encKeys,
  } as any);
  const pub = (res as any).public;
  console.log(JSON.stringify({ result: 'claimed', txId: pub.txId, blockHeight: pub.blockHeight, status: pub.status, seconds: (Date.now() - t) / 1000 }, null, 2));
} catch (e) {
  const msg = String((e as Error)?.message ?? e);
  console.log(JSON.stringify({ result: 'rejected', reason: msg.split('\n')[0].slice(0, 300), seconds: (Date.now() - t) / 1000 }, null, 2));
  process.exitCode = 2;
}
await wallet.stop();
process.exit(process.exitCode ?? 0);
