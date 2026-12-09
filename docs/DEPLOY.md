# 빌드와 배포

[README로 돌아가기](../README.md)

## 준비물

| 도구 | 확인한 버전 | 쓰는 곳 |
|---|---|---|
| Solana CLI | 3.1.10 | 로컬 노드 |
| Agave | 4.4.2 | devnet용 SBPF v3 빌드와 배포 |
| Anchor CLI | 1.1.2 | 프로그램과 IDL 빌드 |
| Node.js | 26 | SDK, 웹, 계정 서버, 스크립트 |
| Xcode | 26.6 | 아이폰 앱 |

Solana 도구가 PATH에 없으면 `PIER_TOOLS_HOME`으로 설치 위치를 알려 줍니다.

## 로컬에서 돌리기

```bash
npm install
anchor build                 # 프로그램과 IDL (로컬 노드용 SBPF v0)
./scripts/demo.sh --reset    # 로컬 노드(28899), 데모 데이터, 계정 서버(8787)
```

- 다음부터는 `./scripts/demo.sh`만 실행하면 이전 데이터로 이어서 켜집니다.
- 웹 콘솔은 http://127.0.0.1:8787, 개발 서버는 `npm run dev`입니다.
- 아이폰 앱은 스크립트를 켜 둔 채 `ios/Pier.xcodeproj`를 Xcode에서 열어 시뮬레이터로 실행합니다. 실제 기기에서는 앱의 전체 탭 > 연결 설정에서 계정 서버 주소를 맥의 IP로 바꿉니다.

## 점검

```bash
npm run test:local
```

깨끗한 로컬 노드를 띄워 전체 흐름 86개 항목을 확인하고 노드를 끕니다. 다른 노드와 포트가 겹치면 `PORT_BASE=48 npm run test:local`처럼 바꿉니다.

아이폰 앱은 화면 테스트 3개로 확인합니다. `./scripts/demo.sh`가 켜져 있어야 하고 실제로 청약과 정산 거래를 보냅니다.

```bash
xcodebuild test -project ios/Pier.xcodeproj -scheme Pier \
  -destination 'platform=iOS Simulator,name=iPhone 17 Pro'
```

## devnet

프로그램 주소는 `FwWBN81X4shn1wL43XVMTetPEB1j8mQUqH1UPJbbKNU3`입니다 ([탐색기](https://explorer.solana.com/address/FwWBN81X4shn1wL43XVMTetPEB1j8mQUqH1UPJbbKNU3?cluster=devnet)).

### 빌드

devnet은 SIMD-0500 이후 SBPF v3로 빌드한 프로그램만 새로 받습니다. Agave 4.4 이상의 도구로 빌드합니다.

```bash
cargo-build-sbf --arch v3 --tools-version v1.57 \
  --manifest-path programs/pier/Cargo.toml --sbf-out-dir target/deploy-v3
```

### 처음 배포

```bash
solana program deploy target/deploy-v3/pier.so \
  --program-id target/deploy/pier-keypair.json --max-len 700000 -u devnet
```

프로그램 계정을 700,000바이트로 잡아 두어 이후 빌드가 조금 커져도 계정을 늘리지 않아도 됩니다. 이 크기만큼의 SOL(약 1.8)이 프로그램에 묶입니다.

### 업그레이드

같은 주소에 덮어씁니다. 업그레이드 권한 키가 서명합니다.

```bash
solana program deploy target/deploy-v3/pier.so \
  --program-id FwWBN81X4shn1wL43XVMTetPEB1j8mQUqH1UPJbbKNU3 \
  --upgrade-authority ~/.config/solana/id.json -u devnet
```

- 업로드 버퍼에 프로그램 크기만큼의 SOL(약 1.7)이 잠깐 필요하고, 끝나면 돌아옵니다.
- 중간에 멈추면 `solana program close <버퍼 주소>`로 SOL을 회수하고 다시 시작합니다.
- 기존 계정 구조를 바꾸면 이미 있는 데이터를 읽지 못합니다. 새 기능은 새 계정 종류로만 더합니다.
- 올린 뒤 `solana program dump`로 받아 빌드 파일과 같은지 확인합니다.

### 데모 데이터

```bash
RPC_URL=https://api.devnet.solana.com npm run seed
```

플랫폼과 역할, 투자자 승인, 상품 4개(운용 중 2, 청약 중 1, 심사 대기 1), 약 3주치 실적과 정산, 부풀린 실적과 정정, 매도 주문을 만듭니다. 자금은 `FUNDER`(기본 `~/.config/solana/id.json`) 키에서 나갑니다. 결과는 `app/src/demo/deployment.devnet.json`에 기록됩니다.

### 공개 RPC가 막힐 때

`api.devnet.solana.com`은 IP마다 요청 수를 제한합니다(429). 배포나 계정 서버가 멈추면 다른 devnet RPC를 씁니다.

```bash
solana program deploy ... -u <다른 devnet RPC 주소>
PIER_CLUSTER=devnet PIER_RPC_URL=<다른 devnet RPC 주소> npm run server
```

`PIER_CLUSTER=devnet`은 계정 서버를 devnet 배포에 붙이고, `PIER_RPC_URL`은 읽고 쓰는 RPC만 바꿉니다.

## 웹 라이브 데모

`main`에 올리면 GitHub Actions(`.github/workflows/pages.yml`)가 `VITE_CLUSTER=devnet`으로 빌드해 GitHub Pages에 올립니다.

- 라이브 데모: https://jeonsubb.github.io/pier
- 부산 관제 화면: https://jeonsubb.github.io/pier/#/live

웹은 브라우저에서 devnet에 직접 붙으므로 따로 켜 둘 서버가 없습니다.

## 데모용 키

투자자, 발행인, 검증기관, 전자등록기관 역할은 저장소의 데모용 키(`app/src/demo/keys.json`)를 씁니다. 계량기 키도 자산마다 정해진 방식으로 만든 데모용 키입니다(`sdk/demo.ts`). devnet 전용이며 실제 자산에 쓰면 안 됩니다.
