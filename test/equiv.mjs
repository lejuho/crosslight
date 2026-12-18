// Checks that Compact 0.37 keccak256 / secp256k1EthereumAddress / secp256k1EcdsaVerify
// agree with ethers v6 on real Ethereum signatures (EIP-191 and EIP-712).
import { pureCircuits } from '../build/pure/contract/index.js';
import { ethers } from 'ethers';
import { secp256k1 } from '@noble/curves/secp256k1.js';

const hex = (u) => ethers.hexlify(u);
const bytes = (h) => ethers.getBytes(h);
let fail = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`); if (!ok) fail++; };

function pointFromPubkey(uncompressedHex) {
  const b = bytes(uncompressedHex); // 0x04 || X || Y
  return { x: BigInt(hex(b.slice(1, 33))), y: BigInt(hex(b.slice(33, 65))), identity: false };
}
function sigFrom(sigHex) {
  const s = ethers.Signature.from(sigHex);
  return { r: BigInt(s.r), s: BigInt(s.s) };
}

for (let i = 0; i < 5; i++) {
  const w = ethers.Wallet.createRandom();
  const pk = pointFromPubkey(w.signingKey.publicKey);

  // address derivation
  check(`addr#${i}`, hex(pureCircuits.addr(pk)).toLowerCase() === w.address.toLowerCase());

  // EIP-191 personal_sign over a 32-byte payload: keccak("\x19Ethereum Signed Message:\n32" || payload)
  const payload = ethers.randomBytes(32);
  const prefix = ethers.toUtf8Bytes('\x19Ethereum Signed Message:\n32');
  const env191 = ethers.concat([prefix, payload]);
  check(`env191 len=60 #${i}`, bytes(env191).length === 60);
  const h191 = pureCircuits.kec60(bytes(env191));
  check(`kec60==hashMessage #${i}`, hex(h191) === ethers.hashMessage(payload));
  const sig191 = await w.signMessage(payload);
  check(`verify191 #${i}`, pureCircuits.verify(h191, sigFrom(sig191), pk) === true);

  // EIP-712
  const domain = { name: 'NightBridge', version: '1', chainId: 1, verifyingContract: '0x' + '11'.repeat(20) };
  const types = { Claim: [{ name: 'campaign', type: 'bytes32' }, { name: 'midnightKey', type: 'bytes32' }] };
  const value = { campaign: hex(ethers.randomBytes(32)), midnightKey: hex(ethers.randomBytes(32)) };
  const domainSep = ethers.TypedDataEncoder.hashDomain(domain);
  const structHash = ethers.TypedDataEncoder.from(types).hash(value);
  const env712 = bytes(ethers.concat(['0x1901', domainSep, structHash]));
  const h712 = pureCircuits.kec66(env712);
  check(`kec66==TypedDataEncoder.hash #${i}`, hex(h712) === ethers.TypedDataEncoder.hash(domain, types, value));
  const sig712 = await w.signTypedData(domain, types, value);
  check(`verify712 #${i}`, pureCircuits.verify(h712, sigFrom(sig712), pk) === true);

  // negative: wrong key must not verify
  const other = pointFromPubkey(ethers.Wallet.createRandom().signingKey.publicKey);
  check(`verify712 wrong key rejects #${i}`, pureCircuits.verify(h712, sigFrom(sig712), other) === false);

  // malleability: high-s twin of the same signature (ethers always emits low-s)
  const s = sigFrom(sig712); const N = secp256k1.CURVE?.n ?? secp256k1.Point.Fn.ORDER;
  const highS = { r: s.r, s: N - s.s };
  check(`high-s twin result #${i}`, true, `(accepted=${pureCircuits.verify(h712, highS, pk)})`);
}
console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
process.exit(fail ? 1 : 0);
