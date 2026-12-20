# Crosslight 3주차 작업 명세 (로컬 Claude Code용)

기간: 2026-12-21 ~ 12-27 (4주차 12-28 ~ 2027-01-03, 기수 종료 2027-01-17)
현재 상태: `main` b217b0d. 청구 컨트랙트가 로컬(네트워크·증명 없이)에서 끝까지 동작하고 테스트 전부 통과.
클라우드 환경에서는 `srs.midnight.network`와 Midnight 노드 접근이 막혀서 못 한 일을 이 PC에서 이어 간다.

## 0. 준비 (먼저 확인)
1. `compact update 0.37.0` 후 `compactc --version`이 `0.37.0`인지 확인.
   - `compact update`가 GitHub API rate limit으로 실패하면 릴리스 zip을 직접 받는다:
     `https://github.com/midnightntwrk/compact/releases/download/compactc-v0.37.0/compactc_v0.37.0_<target>.zip`
2. Docker로 proof server 9.0.2 실행 가능 여부 확인 (이미지 이름·포트는 공식 문서 "Proving transactions locally"를 따를 것, 추측 금지).
3. `npm install && npm run build && npm test` → `ALL PASS` 두 번.

## 1. 실제 증명 생성과 시간 측정 (우선순위 1)
- `--skip-zk` 없이 `compactc contracts/claim.compact build/claim-zk`로 키 생성 (SRS 다운로드가 되는지 확인).
- proof server로 `claim` 회로 증명 1회 생성, 시간·피크 메모리·prover key 크기 기록.
- 결과를 `docs/WEEK3.md`에 표로 남긴다. 측정 PC 사양(CPU, RAM, OS) 함께.
- 완료 기준: k=17 claim 회로의 실측 증명 시간이 문서에 있다.

## 2. shielded 보상 지급 (우선순위 2)
목표: 청구가 성공하면 받는 사람에게 **고정 수량**의 shielded 토큰을 보내서, 돈의 흐름도 가린다.
- 먼저 Compact 0.37 표준 라이브러리에서 shielded 토큰 발행/전송 API(이름·시그니처·받는 사람 타입)를
  공식 문서(`docs.midnight.network/compact/standard-library/exports`)와 midnight-examples에서 확인한다. 추측해서 쓰지 말 것.
- 설계:
  - `recipient` 타입을 shielded 받는 쪽 키 타입으로 바꾸고, EIP-712 메시지에는 그 키의 32바이트 표현을 `bytes32 recipient`로 넣는다.
  - 1회 청구 = 고정 수량(생성자에서 설정). 금액으로 주소가 역추적되지 않게 하기 위함 (docs/WEEK2.md 참고).
  - 토큰 이름/도메인은 캠페인 도메인 구분자에서 파생.
- 테스트 추가: 지급 후 ledger에 받는 사람이 평문으로 남지 않는지, 중복 청구 시 지급이 없는지.
- 회로 크기 재측정 (k=17 유지가 목표, 18이 되면 문서에 기록하고 진행).

## 3. preprod 배포·청구 스크립트 (우선순위 3)
- Midnight.js 6 + Wallet SDK 2.0.1로 `scripts/deploy.ts`, `scripts/claim.ts` 작성.
  - deploy: 주소 목록 파일(줄마다 0x주소) → `Snapshot` → `deployArgs` → 배포 → 컨트랙트 주소 출력.
  - claim: 이더리움 개인키(테스트용, 환경변수) 또는 미리 받은 서명 + 받는 사람 키 → 증명 생성 → 제출.
- 지갑/DUST: preprod faucet과 DUST 등록이 필요하다. 2026년 포럼에 Lace faucet·동기화 문제가 많았으니,
  막히면 공식 문서와 forum.midnight.network 최신 글을 먼저 확인.
- 개인키·시드는 절대 커밋하지 않는다 (`.env`는 .gitignore에 추가).
- 완료 기준: preprod에 배포된 컨트랙트 주소와, 실제로 성공한 청구 트랜잭션 1건, 중복 청구가 거부된 기록.

## 4. 스냅샷 생성 속도 (여유 있으면)
- 현재 `Snapshot`은 1천 개 0.4초, 1만 개 6.9초로 초선형. `test/bench-snapshot.mjs`로 측정.
- `StateBoundedMerkleTree.update`를 매번 새 트리로 받는 부분이 원인인지 확인하고, 일괄 구성이나 레벨별 직접 해시로 개선.
  직접 해시를 쓰면 반드시 `merkleTreePathRoot`와 같은 루트가 나오는지 테스트로 고정.
- 목표: 10만 개 30초 이내.

## 하지 말 것
- 주소·받는 사람을 ledger에 공개하는 변경, 서명 기반 nullifier.
- 테스트를 끄거나 건너뛰어 통과시키기.
- NIGHT 가격·투자·수익 관련 표현.

## 4주차 미리보기 (참고)
- README를 일반 web3 사용자용 소개 + 개발자용 빠른 시작으로 정리, 한국어 가이드.
- EAS 오프체인 어테스테이션 검증 모듈(시간 되면), 데모 영상·발표 자료.
- 공개 한계 정리: "어떤 주소가 청구했는지는 공개, Midnight 신원과 지급은 비공개", PLUME 필요성.
