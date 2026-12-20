# Crosslight 한국어 가이드

Crosslight는 Midnight dApp이 "이더리움에서 이 조건을 만족한 주소"에게 보상을 나눠 줄 때,
**누가 어떤 Midnight 지갑으로 받았는지 드러나지 않게** 해 주는 라이브러리입니다.

> 현재 상태: KR NightForce 2기 Builder 트랙 3주차. Midnight preprod(테스트넷)에서 배포와 청구가
> 동작합니다. **보안 감사를 받지 않았고, 테스트 값만 씁니다.**

---

## 1부. 사용자용

### 무엇을 해 주나요
예를 들어 어떤 dApp이 "12월 1일에 이 이더리움 토큰을 갖고 있던 주소는 보상을 청구할 수 있다"고 정했다고 해 봅시다.

1. dApp이 **스냅샷**(청구할 수 있는 이더리움 주소 목록)을 공개합니다.
2. 사용자는 평소 쓰는 이더리움 지갑(MetaMask 등)으로 **메시지에 서명**합니다. 메시지에는 보상을 받을 Midnight 지갑이 적혀 있습니다.
3. Midnight 지갑이 "서명이 맞고, 내 주소가 목록에 있고, 아직 청구하지 않았다"는 사실을
   **영지식 증명**으로 만들어 제출합니다. 주소 자체는 넣지 않습니다.
4. 컨트랙트가 증명을 확인하고, 정해진 수량의 보상을 **shielded 코인**(내용이 가려진 코인)으로 보냅니다.

- 이더리움에서 자산을 옮기지 않고, 서명에는 가스비가 들지 않습니다.
- dApp은 따로 서버나 회원 데이터베이스를 둘 필요가 없습니다. 검사는 컨트랙트가 합니다.
- 주소 하나당 한 번만 청구할 수 있습니다.

### 무엇이 가려지고, 무엇이 보이나요
| 구분 | 내용 |
|---|---|
| **가려짐** | 보상을 받은 Midnight 지갑이 누구인지, 받은 보상 코인 |
| **보임** | 청구 가능한 주소 목록, 그중 **어떤 주소가 청구했는지**, 청구 시각 |

즉 Crosslight는 **이더리움 신원과 Midnight 신원을 떼어 놓는 것**이지, 이더리움 주소가 참여했다는 사실까지 숨기지는 않습니다.

주의할 점:
- **대신 제출해 주는 곳(relayer)이 있다면** 그곳은 서명과 받는 지갑을 모두 보므로 둘을 연결할 수 있습니다. 체인에는 남지 않지만 relayer는 압니다. 가장 안전한 방법은 내 Midnight 지갑으로 직접 제출하는 것입니다.
- **청구 직후 바로 새 지갑에서 보상을 쓰면** 시간 순서로 짐작될 수 있습니다.
- **목록이 작을수록** 덜 가려집니다. 목록이 몇 명뿐이면 "그중 한 명"이라는 사실만으로도 많이 드러납니다.

"어떤 주소가 청구했는지"가 보이는 이유는 중복 청구를 막는 값(nullifier)을 주소에서 만들기 때문입니다.
서명에서 만들면 같은 사람이 서명을 살짝 바꿔 여러 번 청구할 수 있어서 쓸 수 없습니다.
이 한계를 없애려면 지갑이 개인키로 고정된 값을 만들어 주는 **PLUME(ERC-7524)** 같은 방식이 필요한데,
아직 대부분의 지갑이 지원하지 않습니다. 자세한 내용은 [PRIVACY.md](PRIVACY.md)(영어)에 있습니다.

---

## 2부. 개발자용

### 준비물
| 필요한 것 | 용도 | 비고 |
|---|---|---|
| Node.js 22 이상 | SDK, 테스트, 스크립트 | 26.15에서 확인 |
| `compactc` 0.37.0 | 컨트랙트 컴파일 | `compact update 0.37.0`, 안 되면 GitHub 릴리스 zip |
| Docker | 로컬 proof server | 실제 증명과 preprod에만 필요 |
| Blockfrost 프로젝트 ID | preprod 접속 | "Midnight Preprod" 프로젝트, `nightpreprod…`로 시작 |

### 1단계: 로컬 테스트 (네트워크 없음)
```bash
npm install
npm run build        # 컨트랙트 컴파일 (증명 키 없이)
npm test             # 세 묶음 모두 ALL PASS가 나와야 함
```
테스트는 정상 청구, 중복 청구 거부, 목록 밖 주소 거부, 위조 입력 거부, 그리고 받는 사람·이더리움 주소가 공개 기록에 남지 않는지를 확인합니다.

### 2단계: 실제 증명 만들기
```bash
compactc contracts/claim.compact build/claim-zk          # 증명 키 생성 (약 17초, 285 MB)
docker run -d --name proof-server -p 127.0.0.1:6300:6300 midnightntwrk/proof-server:9.0.2
npm run prove                                            # 청구 증명 1회 (M5 기준 약 16초)
```
proof server는 메모리를 4 GB 넘게 씁니다. Docker Desktop의 메모리 한도를 넉넉히 잡아 주세요.

### 3단계: preprod에서 배포하고 청구하기
`.env` 파일에 `BLOCKFROST_PROJECT_ID=…`를 넣습니다. `.env`는 git에서 제외되어 있으니 키가 커밋되지 않습니다.

```bash
npm run wallet -- --new     # 테스트 지갑과 테스트용 이더리움 키를 .env에 생성
npm run wallet              # 동기화 → faucet tNIGHT 대기 → DUST 등록
```
- 처음 동기화는 **15분 안팎** 걸립니다. 이후에는 저장된 상태(`.wallet-state/`)에서 이어서 몇 초면 끝납니다.
- 화면에 나오는 `mn_addr_preprod1…` 주소를 [preprod faucet](https://faucet.preprod.midnight.network/)에 넣으면 tNIGHT를 받습니다.
- tNIGHT를 DUST 생성에 등록해야 수수료(DUST)가 생깁니다. 스크립트가 알아서 등록하고 기다립니다.

```bash
npm run deploy -- deployments/preprod-addresses.txt     # 주소 목록으로 캠페인 배포
npm run claim                                            # 이 지갑으로 보상 받기
npm run claim                                            # 다시 하면 "already claimed"로 거부
npm run balance                                          # 잔액 확인
```

**다른 지갑으로 보상 받기**: 받는 지갑의 **shielded 주소**(`mn_shield-addr_…`)를 넘깁니다.
```bash
npm run claim -- --recipient mn_shield-addr_preprod1...
```
보상 코인은 받는 사람만 풀 수 있게 암호화해서 보내야 하는데, 그때 필요한 암호화 공개키가 shielded 주소에 들어 있습니다.
코인 공개키만 주면 Midnight.js가 트랜잭션을 만들지 않습니다. 받는 지갑의 shielded 주소는 `npm run wallet`이나 `npm run balance`에서 확인할 수 있습니다.

### 내 dApp에서 SDK 쓰기
```js
import { Snapshot, campaignDomain, deployArgs, CLAIM_TYPES, claimInputs, witnesses } from './sdk/index.mjs';

const snapshot = await Snapshot.build(addresses);              // 주소 목록 → 머클 트리 (큰 목록은 여러 스레드)
const domain = campaignDomain({ name: '내 캠페인', verifyingContract: '0x…' });
const args = deployArgs(snapshot, domain, 1000n);              // 배포 인자: 1회 청구당 1000

// 사용자 쪽: 이더리움 지갑에서 서명받고 회로 입력을 만든다.
const signature = await signer.signTypedData(domain, CLAIM_TYPES, { recipient: '0x' + coinPublicKeyHex });
const { recipient, sig, pk } = claimInputs(domain, recipientBytes, signature);
// claim 회로를 [recipient, sig, pk]와 witnesses(snapshot)로 호출한다.
// 전체 Midnight.js 호출은 scripts/claim.ts에 있다.
```

### 자주 막히는 곳
| 증상 | 원인과 해결 |
|---|---|
| `BLOCKFROST_PROJECT_ID is not set` | `.env`에 preprod용 프로젝트 ID를 넣습니다. Midnight가 직접 운영하던 preprod 접속 주소는 2026년 10~11월에 종료되어 Blockfrost를 거쳐야 합니다. |
| 동기화 중 `Wallet.Sync: [object ErrorEvent]`가 보임 | 연결이 잠깐 끊긴 기록입니다. 대개 자동으로 다시 붙으니 기다리면 됩니다. |
| `Unable to resolve encryption public key for recipient` | 다른 지갑에 보낼 때 코인 공개키만 넘긴 경우입니다. shielded 주소를 넘기세요. |
| `failed assert: already claimed` | 정상입니다. 그 주소는 이미 청구했습니다. 제출 전에 로컬에서 걸러져서 수수료가 들지 않습니다. |
| 증명이 느리거나 proof server가 죽음 | Docker 메모리 한도를 확인하세요. 증명 1회에 4 GB 넘게 씁니다. |
| npm 패키지를 못 찾음 | Midnight.js 6은 `@midnightntwrk/`(하이픈 없음) 아래에 있습니다. `@midnight-ntwrk/midnight-js-*`는 5.0.1에서 멈췄습니다. |

### 더 읽을거리
- [PRIVACY.md](PRIVACY.md): 공개되는 것과 가려지는 것, 그리고 그 이유
- [WEEK3.md](WEEK3.md): 증명 시간, 보상 지급 설계, preprod 실행 기록, 스냅샷 속도
- [WEEK2.md](WEEK2.md): 로컬 청구 흐름과 거부 사례

---

이 프로젝트는 감사를 받지 않은 실험용 코드입니다. 보상 토큰은 테스트용이며, 어떤 가치도 약속하지 않습니다.
