// Deploy contracts/claim.compact to preprod.
//
//   npm run deploy -- <addresses.txt> [--name "Campaign name"] [--amount 1000]
//
// addresses.txt: one 0x Ethereum address per line (blank lines and # comments ignored).
// Writes deployments/<network>.json, which claim.ts reads.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { deployContract } from '@midnightntwrk/midnight-js-contracts';
// @ts-ignore plain JS SDK
import { Snapshot, campaignDomain, deployArgs, domainSeparator } from '../sdk/index.mjs';
import { PRIVATE_STATE_ID, buildProviders, compiledClaim, deploymentFile, logger, openWallet, preprodConfig } from './lib/network.js';

const argv = process.argv.slice(2);
const opt = (name: string, dflt: string) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : dflt; };
const file = argv.find((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
if (!file) { console.error('usage: npm run deploy -- <addresses.txt> [--name NAME] [--amount N]'); process.exit(1); }

export const readAddresses = (path: string): string[] =>
  readFileSync(path, 'utf8').split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean);

const addresses = readAddresses(file);
const name = opt('name', 'Crosslight preprod test campaign');
const amount = BigInt(opt('amount', '1000'));
// verifyingContract: Midnight has no EVM address for the campaign; a fixed value keeps the domain stable.
const domain = campaignDomain({ name, verifyingContract: process.env['CAMPAIGN_VERIFYING_CONTRACT'] ?? '0x0000000000000000000000000000000000000000' });
const snapshot = await Snapshot.build(addresses);
logger.info(`snapshot: ${addresses.length} addresses, root ${snapshot.root().field}`);

const config = preprodConfig();
const wallet = await openWallet(config);
const providers = buildProviders(wallet, config);

const t = Date.now();
const deployed = await deployContract(providers as any, {
  compiledContract: compiledClaim(snapshot),
  privateStateId: PRIVATE_STATE_ID,
  initialPrivateState: {},
  args: deployArgs(snapshot, domain, amount),
} as any);
const pub = (deployed as any).deployTxData.public;
const record = {
  network: config.networkId,
  contractAddress: pub.contractAddress,
  txId: pub.txId,
  blockHeight: pub.blockHeight,
  status: pub.status,
  deployedAt: new Date().toISOString(),
  seconds: (Date.now() - t) / 1000,
  campaign: { domain, domainSeparator: domainSeparator(domain), rewardAmount: amount.toString() },
  snapshot: { file: relative(dirname(deploymentFile(config.networkId)), resolve(file)), size: addresses.length, root: snapshot.root().field.toString() },
};
mkdirSync(dirname(deploymentFile(config.networkId)), { recursive: true });
writeFileSync(deploymentFile(config.networkId), JSON.stringify(record, null, 2) + '\n');
console.log(JSON.stringify(record, null, 2));
await wallet.stop();
process.exit(0);
