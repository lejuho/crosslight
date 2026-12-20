// End-to-end local run of contracts/claim.compact (no network, no proofs):
// real EIP-712 signatures from ethers wallets, a JS-built snapshot tree, in-circuit checks.
import * as rt from '@midnight-ntwrk/compact-runtime';
import { ethers } from 'ethers';
import { Contract, ledger } from '../build/claim/contract/index.js';
import { Snapshot, campaignDomain, CLAIM_TYPES, deployArgs, claimInputs, witnesses, rewardDomainSep } from '../sdk/index.mjs';

let fail = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`); if (!cond) fail++; };
async function expectReject(name, fn, msg) {
  try { await fn(); ok(name, false, '(accepted)'); }
  catch (e) { ok(name, String(e.message ?? e).includes(msg), `(${String(e.message ?? e).split('\n')[0].slice(0, 70)})`); }
}

// --- snapshot of 50 eligible wallets + 1 outsider
const holders = Array.from({ length: 50 }, () => ethers.Wallet.createRandom());
const outsider = ethers.Wallet.createRandom();
const snapshot = new Snapshot(holders.map((w) => w.address));
const domain = campaignDomain({ name: 'Crosslight test campaign', verifyingContract: '0x' + 'cc'.repeat(20) });

// --- deploy locally
const REWARD = 1000n;
const coinPk = rt.sampleCoinPublicKey?.() ?? '00'.repeat(32);
const address = rt.sampleContractAddress();
const contract = new Contract(witnesses(snapshot));
const init = await contract.initialState(rt.createConstructorContext({}, coinPk), ...deployArgs(snapshot, domain, REWARD));
let state = init.currentContractState;
ok('deploy: root stored', ledger(state.data ?? state).snapshotRoot.field === snapshot.root().field);
ok('deploy: payout amount and token domain stored', ledger(state.data ?? state).rewardAmount === REWARD
  && ethers.hexlify(ledger(state.data ?? state).rewardDomainSep) === ethers.hexlify(rewardDomainSep(domain)));

async function claim(wallet, recipient, { domainOverride, sigOverride } = {}) {
  const value = { recipient: ethers.hexlify(recipient) };
  const signature = sigOverride ?? await wallet.signTypedData(domainOverride ?? domain, CLAIM_TYPES, value);
  const inp = claimInputs(domainOverride ?? domain, recipient, signature);
  const ctx = rt.createCircuitContext({ circuitId: 'claim', contractAddress: address, coinPublicKeyOrZswapState: coinPk, contractState: state, privateState: {} });
  const res = await contract.circuits.claim(ctx, inp.recipient, inp.sig, inp.pk);
  state = res.context.currentQueryContext?.state ?? res.context.callContext?.currentQueryContext?.state ?? state;
  return res;
}
const L = () => ledger(state.state ?? state.data ?? state);

// --- payout helpers
const hex = (b) => ethers.hexlify(b).slice(2);
const payouts = (res) => res.context.zswapLocalStates[address]?.outputs ?? [];
// every byte string anywhere in a value, as hex, so a needle can be searched in either byte order
function allBytes(v, out = []) {
  if (v instanceof Uint8Array) out.push(hex(v));
  else if (Array.isArray(v)) v.forEach((x) => allBytes(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => allBytes(x, out));
  return out;
}
const leaks = (haystack, needle) => {
  const all = allBytes(haystack).join('|');
  return all.includes(hex(needle)) || all.includes(hex(Uint8Array.from(needle).reverse()));
};
const transcriptOf = (res) => res.context.callProofDataTrace.at(-1).publicTranscript;
const color = rt.rawTokenType(rewardDomainSep(domain), address); // hex, no 0x

const r1 = ethers.randomBytes(32);
const res7 = await claim(holders[7], r1);
ok('holder #7 claims', L().claimed.size() === 1n);
const out7 = payouts(res7);
ok('payout: exactly one shielded coin minted', out7.length === 1);
ok('payout: coin goes to the signed recipient', out7[0]?.recipient.is_left && hex(out7[0].recipient.left.bytes) === hex(r1));
ok('payout: fixed amount, campaign token', out7[0]?.coinInfo.value === REWARD && hex(out7[0].coinInfo.color) === color);
// detector sanity: a 32-byte value that IS public (the token domain) must be found, or the checks below prove nothing
ok('payout: leak detector finds public 32-byte values', leaks(transcriptOf(res7), rewardDomainSep(domain)));
ok('payout: recipient not in public transcript', !leaks(transcriptOf(res7), r1));
ok('payout: coin nonce not in public transcript', !leaks(transcriptOf(res7), out7[0].coinInfo.nonce));
ok('payout: address not in public transcript', !leaks(transcriptOf(res7), ethers.getBytes(holders[7].address)));

const res42 = await claim(holders[42], r1); // a second holder paying the same Midnight key
ok('holder #42 claims', L().claimed.size() === 2n);
ok('payout: same recipient twice gets coins with different nonces',
  payouts(res42).length === 1 && hex(payouts(res42)[0].coinInfo.nonce) !== hex(out7[0].coinInfo.nonce));

const before = L().claimed.size();
await expectReject('same address twice (new recipient)', () => claim(holders[7], ethers.randomBytes(32)), 'already claimed');
ok('payout: rejected double claim mints nothing and leaves ledger unchanged', L().claimed.size() === before);
await expectReject('outsider not in snapshot', () => claim(outsider, ethers.randomBytes(32)), 'address not in snapshot');
const otherDomain = campaignDomain({ name: 'Some other dApp', verifyingContract: '0x' + 'dd'.repeat(20) });
await expectReject('signature for another campaign', async () => {
  const sig = await holders[3].signTypedData(otherDomain, CLAIM_TYPES, { recipient: ethers.hexlify(r1) });
  // claimInputs recovers a key from this campaign's digest -> a random key, not holder #3
  return claim(holders[3], r1, { sigOverride: sig });
}, 'not in snapshot');
await expectReject('recipient swapped after signing', async () => {
  const sig = await holders[5].signTypedData(domain, CLAIM_TYPES, { recipient: ethers.hexlify(r1) });
  const inp = claimInputs(domain, r1, sig);
  const ctx = rt.createCircuitContext({ circuitId: 'claim', contractAddress: address, coinPublicKeyOrZswapState: coinPk, contractState: state, privateState: {} });
  return contract.circuits.claim(ctx, { bytes: ethers.randomBytes(32) }, inp.sig, inp.pk);
}, 'bad signature');
await expectReject('high-s twin of a used signature still blocked', async () => {
  const sig = ethers.Signature.from(await holders[7].signTypedData(domain, CLAIM_TYPES, { recipient: ethers.hexlify(r1) }));
  const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
  const inp = claimInputs(domain, r1, sig.serialized);
  const ctx = rt.createCircuitContext({ circuitId: 'claim', contractAddress: address, coinPublicKeyOrZswapState: coinPk, contractState: state, privateState: {} });
  return contract.circuits.claim(ctx, inp.recipient, { r: inp.sig.r, s: N - inp.sig.s }, inp.pk);
}, 'already claimed');
// malicious prover: witness lies about the path (checked in-circuit, not just in JS)
async function claimWithWitness(w, wallet) {
  const c = new Contract(w);
  const rcp = ethers.randomBytes(32);
  const inp = claimInputs(domain, rcp, await wallet.signTypedData(domain, CLAIM_TYPES, { recipient: ethers.hexlify(rcp) }));
  const ctx = rt.createCircuitContext({ circuitId: 'claim', contractAddress: address, coinPublicKeyOrZswapState: coinPk, contractState: state, privateState: {} });
  return c.circuits.claim(ctx, inp.recipient, inp.sig, inp.pk);
}
const holderPath = snapshot.pathFor(ethers.getBytes(holders[9].address));
await expectReject('outsider borrows a holder\'s path', () => claimWithWitness({ ...witnesses(snapshot), snapshotPath: (ctx) => [ctx.privateState, holderPath] }, outsider), 'path leaf mismatch');
const fake = new Snapshot([...holders.map((w) => w.address), outsider.address]);
await expectReject('outsider uses a path from a forged snapshot', () => claimWithWitness({ ...witnesses(snapshot), snapshotPath: (ctx, a) => [ctx.privateState, fake.pathFor(a)] }, outsider), 'not in snapshot');

const ledgerBytes = [...L().claimed, L().rewardDomainSep, L().campaignDomainSep, L().claimTypeHash];
ok('ledger never stores addresses or recipients',
  !leaks(ledgerBytes, ethers.getBytes(holders[7].address)) && !leaks(ledgerBytes, r1) && !leaks(state, r1));

console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
process.exit(fail ? 1 : 0);
