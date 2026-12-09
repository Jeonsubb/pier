# 기술 문서: 솔라나 위에서 실물자산 수익권을 토큰으로 만드는 방법

[README로 돌아가기](../README.md) · [요약본: 구조와 규칙](ARCHITECTURE.md) · [배포](DEPLOY.md)

이 문서는 Pier가 솔라나에서 무엇을 어떻게 하는지 코드 수준까지 설명합니다. 숫자와 조건은 모두 `programs/pier/src/lib.rs`, `programs/pier/src/state.rs`, `sdk/`, `adapters/`에서 확인한 값입니다. 프로그램은 솔라나 devnet `FwWBN81X4shn1wL43XVMTetPEB1j8mQUqH1UPJbbKNU3`에 배포돼 있습니다.

## 목차

1. [전체 구성](#1-전체-구성)
2. [Solana devnet에서 실제로 돌아가는 방식](#2-solana-devnet에서-실제로-돌아가는-방식)
3. [왜 솔라나인가](#3-왜-솔라나인가)
4. [토큰화 모델: Token-2022 수익권](#4-토큰화-모델-token-2022-수익권)
5. [온체인 계정(PDA)](#5-온체인-계정pda)
6. [발행: 신고에서 배정까지](#6-발행-신고에서-배정까지)
7. [실적 검증: 세 겹](#7-실적-검증-세-겹)
8. [정산과 배당 회계](#8-정산과-배당-회계)
9. [운용사 보증금](#9-운용사-보증금)
10. [devnet 실제 사례 한 건](#10-devnet-실제-사례-한-건)
11. [보유자 간 매매(동시결제)](#11-보유자-간-매매동시결제)
12. [이전, 처분제한, 강제 이전](#12-이전-처분제한-강제-이전)
13. [만기 상환과 소각](#13-만기-상환과-소각)
14. [명령 26개 전체](#14-명령-26개-전체)
15. [이벤트와 오류](#15-이벤트와-오류)
16. [클라이언트 구조](#16-클라이언트-구조)
17. [빌드와 배포](#17-빌드와-배포)
18. [보안 모델과 한계](#18-보안-모델과-한계)
19. [점검 86개](#19-점검-86개)

---

## 1. 전체 구성

![전체 구성](diagrams/architecture.png)

| 층 | 구성 요소 | 역할 |
|---|---|---|
| 사용자 | 웹 (React + Vite, GitHub Pages) | 정적 파일. 브라우저가 devnet RPC에 직접 붙어 읽고, 데모 키로 서명해 보냄 |
| | 아이폰 앱 (SwiftUI, iOS 26) | 키를 갖지 않음. 계정 서버를 통해 읽고 실행 |
| | 부산 관제 화면 (`#/live`) | 같은 체인 기록을 지도와 그래프로 보여 주는 발표용 화면 |
| 서명·조회 | `app/src/api.ts` + `sdk/` | 웹과 서버가 함께 쓰는 한 벌의 코드. 명령 조립, PDA 계산, 묶음 읽기 |
| | 계정 서버 (`server/index.ts`, Node) | 같은 `api.ts`를 Node에서 실행. `/api/state`, `/api/<명령>` |
| | 검증 계산 (`adapters/`) | 태양광: 일사량으로 기대 발전량. 선박: 거리·속력으로 기준 연료 |
| 체인 | Pier 프로그램 (Anchor 1.1, Rust) | 명령 26개. 규칙과 상태 전부 |
| | Token-2022 수익권 민트 | 상품마다 하나. 기본 동결 + 영구 위임 |
| | 금고 3개 (PDA 소유 토큰 계정) | 청약 에스크로, 배당, 운용사 보증금 |
| 체인 밖 | Open-Meteo | 시간별 일사량 (`shortwave_radiation`) |
| | 원본 파일 | 계량 원본, 검증 근거, 서류. 체인에는 SHA-256 해시만 |

핵심 설계는 "규칙과 돈은 체인, 무거운 원본은 체인 밖, 둘은 해시로 묶는다"입니다. 그래서 웹은 백엔드 없이도 동작하고, 누구나 원본 파일을 받아 해시를 다시 계산해 체인 기록과 대조할 수 있습니다.

## 2. Solana devnet에서 실제로 돌아가는 방식

![devnet에서 거래 한 건이 처리되는 순서](diagrams/devnet-lifecycle.png)

### 2.1 devnet에 올라가 있는 것

devnet은 솔라나 재단이 운영하는 공개 테스트 네트워크입니다. 메인넷과 같은 검증인 소프트웨어로 돌아가지만 SOL에 시장 가치가 없습니다. 아래 값은 2026년 12월 9일 오후에 RPC로 직접 읽은 것입니다(RPC 노드 버전 solana-core 4.4.2, epoch 1229).

| 계정 | 주소 | 소유 프로그램 | 내용 |
|---|---|---|---|
| Pier 프로그램 | `FwWBN81X4shn1wL43XVMTetPEB1j8mQUqH1UPJbbKNU3` | BPF Upgradeable Loader | 실행 가능(executable) 표시가 된 36바이트 계정. 실제 코드가 든 ProgramData 주소만 가리킵니다 |
| ProgramData | `7ujVWt5QNerKGrf58Fuu8hqWq4fU3NzWudDpcyRTuP8i` | BPF Upgradeable Loader | SBPF v3 바이트코드 671,416바이트. 임대료로 약 1.73 SOL이 묶여 있고, 업그레이드 권한은 배포 키 `13TYVUNZvaEfqJUVA3JqVQ94evvEcJatpjpPPyYvQrdJ`가 가집니다 |
| 수익권 민트 (상품마다) | 예: `["unit_mint", Asset #0]` | Token-2022 (`TokenzQd…`) | 소수점 0, 기본 동결, 영구 위임 = Asset PDA |
| 정산용 테스트 원화 | `EcUPdduCwW7MyM8AzNrvPJiherXtkf8awJDZfpQYp3an` | SPL Token (`Tokenkeg…`) | 청약금, 배당, 보증금이 오가는 돈. 실제 가치는 없습니다 |
| 상품 계정 Asset #0 | `2PA74dj19RHtpcUqbraM5K8rhKR5NezfGh5aVdSbaux5` | Pier 프로그램 | 미음산단 태양광 1호. 임대료 0.003605 SOL |

프로그램 계정과 코드 계정이 나뉘어 있어서, 업그레이드는 ProgramData 안의 바이트코드만 바꿉니다. 그래서 주소와 모든 상품·투자자 계정은 그대로 남습니다. 이번 해커톤 중에도 운용사 보증금 기능을 이 방식으로 같은 주소에 올렸습니다.

### 2.2 거래 한 건이 처리되는 순서

1. **조립과 서명 (브라우저)**: `api.ts`가 명령을 만들고, 필요하면 앞에 `ComputeBudget`(연산 한도 400,000)이나 Ed25519 서명 검증 명령을 붙입니다. 최근 블록해시를 넣고 그 역할의 데모 키로 서명합니다. 수수료는 첫 서명자가 냅니다.
2. **전송 (공개 RPC)**: JSON-RPC `sendTransaction`으로 `api.devnet.solana.com`에 보냅니다. RPC 노드는 이를 지금과 다음 차례의 리더 검증인에게 QUIC으로 넘깁니다. 솔라나에는 대기열(멤풀)이 없고 리더가 바로 받습니다.
3. **리더 검증인 (슬롯 약 0.4초)**: 리더가 자기 슬롯에 거래를 블록에 넣습니다. 먼저 서명을 확인하고, 거래가 쓰는 계정을 잠근 뒤 명령을 순서대로 실행합니다.
4. **실행 (Pier 프로그램)**: 런타임이 ProgramData의 바이트코드를 불러 실행합니다. Pier는 필요한 만큼 다른 프로그램을 CPI로 부릅니다. 토큰을 풀고 얼리고 옮길 때는 Token-2022, 돈을 옮길 때는 SPL Token, 새 PDA 계정을 만들 때는 System 프로그램입니다.
5. **계정 기록**: 실행이 끝나면 바뀐 계정 데이터가 기록됩니다. 명령 하나라도 실패하면 거래 전체가 취소되고 수수료만 빠집니다. "토큰은 옮겨졌는데 대금은 안 나간" 중간 상태는 생기지 않습니다.
6. **확정**: processed → confirmed(검증인 지분 2/3 이상이 투표, 보통 1초 안팎) → finalized(그 위로 31개 이상 블록이 쌓임, 약 13초). Pier 화면은 confirmed를 기준으로 하며, `getSignatureStatuses`를 1초 간격으로 물어 확인합니다.
7. **화면 갱신**: 확정되면 관련 PDA를 `getMultipleAccountsInfo`로 다시 읽습니다. 활동 기록은 `getSignaturesForAddress`와 `getTransaction`으로 거래 로그를 받아, `Program data:` 줄에 남은 Anchor 이벤트를 풀어서 만듭니다. 거래마다 `explorer.solana.com/tx/<서명>?cluster=devnet` 링크가 붙습니다.

### 2.3 거래 하나 안에서 일어나는 일 (실적 제출)

![거래 하나 안에서 일어나는 일](diagrams/devnet-transaction.png)

실적 제출 거래에는 명령이 두 개 들어 있습니다.

1. **Ed25519 서명 검증**: 솔라나 런타임에 내장된 검증 프로그램(`Ed25519SigVerify111…`)입니다. 계량기 공개키, 서명, 101바이트 메시지를 받아 서명이 맞는지 런타임이 직접 확인합니다. 틀리면 거래 전체가 그 자리에서 실패합니다.
2. **Pier `submit_report`**: 명령어 시스템 변수(instructions sysvar)에서 바로 앞 명령을 읽어, 그 명령이 정말 Ed25519 검증이고 공개키가 이 상품의 계량기이며 메시지가 제출값으로 만든 101바이트와 같은지 대조합니다. 통과하면 System 프로그램으로 Report PDA를 새로 만들고(임대료는 데이터 수집기 키가 냄), Asset의 실적 수와 마지막 기간을 갱신합니다.

이 거래의 수수료가 다른 거래의 두 배(10,000 lamports)인 이유는, 솔라나가 Ed25519 검증 명령이 확인한 서명도 서명 하나로 쳐서 수수료를 매기기 때문입니다.

### 2.4 실제 devnet 거래 측정값

12월 9일 devnet에서 실제로 처리된 거래를 RPC로 다시 읽은 값입니다. 서명을 누르면 탐색기에서 같은 내용을 볼 수 있습니다.

| 명령 | 시각 (KST) | 명령 수 | 계정 수 | 연산량 (CU) | 수수료 (lamports) | 호출된 프로그램 | 거래 |
|---|---|---|---|---|---|---|---|
| 실적 제출 `submit_report` | 17:16:19 | 2 (Ed25519 + Pier) | 7 | 26,233 | 10,000 | Pier → System | [66QWX4Gt…](https://explorer.solana.com/tx/66QWX4Gt7ic8pcg3jZDzGtpsShRrCD1xt7SvrsaoGCfna5FPLHpsNL2m27j41gTddyYRvMzQsprxPYBxhDatvzz8?cluster=devnet) |
| 대조 `verify_report` | 10:44:50 | 1 | 4 | 22,887 | 5,000 | Pier | [3ZtGnf7n…](https://explorer.solana.com/tx/3ZtGnf7nQA7fEih8q87dgJ71KYs1pk1vHCWLgEyUtmvBXwUnK9TUBFfwTMmdf6hnjPzL6caBWzRAaYatYCMeWdiL?cluster=devnet) |
| 보증금 몰수 `slash_reserve` (11월 27일 건) | 10:44:08 | 1 | 11 | 43,234 | 5,000 | Pier → SPL Token | [2qT75che…](https://explorer.solana.com/tx/2qT75chexPehg1wXw2AvvqkT4XdFzJe7RNma99JYcwqNXg7a6nWad6jCUEouQqxBPRQ36YbG7LnSfseVGKDWLsjr?cluster=devnet) |
| 정산 `settle_report` | 10:45:14 | 2 (ComputeBudget + Pier) | 13 | 41,770 | 5,000 | Pier → SPL Token | [4DeQWM2w…](https://explorer.solana.com/tx/4DeQWM2wjfadgmj5SpC7GDCVUzRUKA9SknvuGeArM2EgHfFaP5H1ccXV92HuY7QMLNw156kFUwkQvCJyAEy2TSCc?cluster=devnet) |
| 매수 `buy_listing` | 10:51:27 | 2 (ComputeBudget + Pier) | 20 | 67,297 | 5,000 | Pier → SPL Token(대금) + Token-2022(수익권) | [rqy9vLPV…](https://explorer.solana.com/tx/rqy9vLPVrTvkK3LT3hzWibsSokkMi44rsk6gKJHdCgxBCJZQSseMPTEu1C3dvrUVf4LpYBt4tMeAVWY7rw69Vsv?cluster=devnet) |
| 배당 받기 `claim` | 14:35:26 | 1 | 8 | 20,878 | 5,000 | Pier → SPL Token | [3NSwgXcP…](https://explorer.solana.com/tx/3NSwgXcPTmWzeTQuHFwPSJFxs1E7QRx5339BUDt4487RpZjXRpo5EVma2Q68jT3hPR5j59kwAtPt9ascCPnozxiV?cluster=devnet) |

- 가장 무거운 매수도 연산량이 7만 CU 안쪽입니다. 대금 이전, 수익권 해동·이전·재동결, 양쪽 배당 정리가 한 거래에 다 들어 있습니다.
- 매수 한 건에 두 토큰 프로그램이 함께 불립니다. 대금은 SPL Token의 테스트 원화, 수익권은 Token-2022 민트입니다.

### 2.5 비용

| 항목 | devnet 실측 | 설명 |
|---|---|---|
| 거래 수수료 | 서명 하나당 5,000 lamports (0.000005 SOL) | 우선순위 수수료는 쓰지 않습니다. 실적 제출은 서명이 둘로 계산돼 10,000 |
| 새 계정 임대료 | 400바이트 약 0.00136 SOL, 1,000바이트 약 0.0029 SOL | 계정을 만들 때 예치하고, 계정을 닫으면 돌려받는 돈 |
| 프로그램 코드 | 약 1.73 SOL | ProgramData 크기에 비례. 업그레이드 때는 같은 크기의 버퍼를 잠시 더 예치했다가 돌려받습니다 |

devnet SOL은 시장 가치가 없는 테스트 화폐입니다. 심사 기간에 누구나 눌러 볼 수 있도록 데모 지갑마다 0.1~0.25 SOL을 넣어 두었습니다.

### 2.6 공개 RPC의 제한과 대응

- `api.devnet.solana.com`은 IP별로 요청 수를 제한하고, 넘으면 429를 돌려줍니다.
- SDK의 연결 래퍼(`sdk/connection.ts`)는 동시에 4개까지만 보내고, 429와 5xx에는 점점 길게 기다리며 최대 12번 다시 시도합니다. 확정 확인은 웹소켓 대신 1초 간격 폴링입니다.
- 화면은 devnet에서 30초마다 다시 읽고, 로그 구독(`onLogs`)이 되면 새 거래가 보이는 즉시 다시 읽습니다.
- 같은 IP에서 요청이 몰리면 확정까지 오래 걸립니다. 12월 9일 같은 IP에서 여러 작업이 동시에 devnet을 쓰는 동안 실적 제출 하나가 136초 걸렸고, 평소 매수는 약 40초였습니다(대기 시간 포함).
- 업그레이드 때 이 제한으로 업로드가 멈춘 적이 있어, 그때는 다른 공개 RPC로 배포했습니다. 계정 서버는 `PIER_RPC_URL`로 RPC를 바꿀 수 있습니다.

### 2.7 메인넷으로 옮길 때 바뀌는 것

| 항목 | devnet 데모 | 메인넷 |
|---|---|---|
| 코드 | 같음 | 같음. 같은 프로그램 키로 배포하면 주소도 같게 둘 수 있습니다 |
| 서명 | 저장소에 든 데모 키 | 투자자는 자기 지갑, 기관은 각자 키(하드웨어 보안 모듈), 계량기는 기기 안의 키 |
| 돈 | 테스트 원화 토큰 | 예치금 연동 또는 원화 스테이블코인(제도 3단계) |
| RPC | 공개 RPC | 전용 RPC(유료) |
| 법적 장부 | 없음 | 예탁원과 계좌관리기관이 참여하는 허가형 원장. 솔라나는 검증·정산·공시 층 ([보안 모델과 한계](#18-보안-모델과-한계)) |

## 3. 왜 솔라나인가

| 필요한 것 | 솔라나에서 쓰는 기능 |
|---|---|
| 매일 정산(태양광)해도 비용이 남아야 함 | 거래 수수료가 낮고 확정이 빠름 |
| 승인 계좌만 보유, 플랫폼을 거쳐서만 이동 | Token-2022 확장(DefaultAccountState, PermanentDelegate)을 토큰 단계에서 강제 |
| 계량기 서명을 싸게 확인 | 런타임 내장 Ed25519 서명 검증 프로그램 + instructions sysvar |
| 색인 서버 없이 상품별 기록 찾기 | PDA: 시드만 알면 계정 주소를 누구나 계산 |
| 해외 발행으로의 확장 | DB증권과 솔라나 재단의 협약(2026.2)에 솔라나 기반 해외 STO 검토가 들어 있음 |

## 4. 토큰화 모델: Token-2022 수익권

![토큰 설계](diagrams/token.png)

상품 하나를 등록하면(`create_asset`) 프로그램이 수익권 민트를 직접 만듭니다. 확장은 민트 초기화보다 먼저 켜야 하므로 계정 생성부터 손으로 합니다.

```text
space = ExtensionType::try_calculate_account_len::<Mint>([DefaultAccountState, PermanentDelegate])
system_program::create_account(unit_mint PDA ["unit_mint", asset], owner = Token-2022)
default_account_state_initialize(AccountState::Frozen)
permanent_delegate_initialize(delegate = Asset PDA)
initialize_mint2(decimals = 0, mint_authority = Asset PDA, freeze_authority = Asset PDA)
```

| 속성 | 값 | 의미 |
|---|---|---|
| 소수점 | 0 | 1토큰 = 1좌. 좌 단위로만 존재 |
| 기본 계정 상태 | Frozen | 투자자 토큰 계정(ATA)은 만들어지는 순간 얼어 있음 |
| 영구 위임 | Asset PDA | 상품 계정이 모든 보유분을 옮기거나 태울 수 있음 |
| 민트 권한 | Asset PDA | 배정 때만 프로그램이 찍음. 발행 총량 상한 안에서만 |
| 동결 권한 | Asset PDA | 프로그램 명령 안에서만 잠깐 풀었다 다시 얼림 |

**직접 전송이 실패하는 이유**: 투자자 토큰 계정은 기본 동결 상태라 Phantom 같은 지갑에서 보내도 Token-2022 프로그램이 `AccountFrozen`으로 거부합니다. 풀 수 있는 키는 Asset PDA뿐이고, PDA는 개인 키가 없어 Pier 프로그램만 서명할 수 있습니다. 즉 토큰이 움직이는 유일한 길은 Pier 명령이고, Pier 명령은 움직이기 전에 자격·한도·처분제한·주문 수량을 확인합니다.

**토큰 잔액과 장부**: 토큰 계정 잔액과 별도로 프로그램은 `Position` 계정에 보유 좌수, 처분제한 수량(`locked`), 매도 주문 수량(`listed`), 배당 계산값을 둡니다. 두 값은 모든 명령에서 함께 움직이고, 전자등록기관 역할이 `attest_supply`로 "민트 총발행량 = 판매 좌수 − 소각 좌수"를 대사합니다.

**돈(정산용 토큰)**: 데모의 돈은 테스트 원화 SPL 토큰입니다. 청약금, 배당, 보증금은 모두 Asset PDA가 소유한 금고 토큰 계정에 있고 프로그램 명령으로만 나갑니다.

## 5. 온체인 계정(PDA)

![PDA 지도](diagrams/accounts.png)

| 계정 | 시드 | 필드 (state.rs) |
|---|---|---|
| Platform | `["platform"]` | admin, kyc_authority, registrar, asset_count |
| IssuerRecord | `["issuer", wallet]` | wallet, approved, name(≤64) |
| InvestorRecord | `["investor", wallet]` | wallet, status(0 없음, 1 승인, 2 취소), class(0 일반, 1 전문), updated_at |
| Asset | `["asset", id(u64 le)]` | 아래 표 |
| Position | `["position", asset, investor]` | units, locked, listed, reward_debt(u128), pending, claimed |
| Subscription | `["subscription", asset, investor]` | requested, paid, allocated, refunded, settled |
| Report | `["report", asset, index(u64 le)]` | period_start/end, metric, revenue, data_hash·uri, status, reference, attestations[≤3](verifier, reference), meter_signed, deviation_bps, evidence_hash·uri, submitted/verified/settled_at, investor_amount |
| Listing | `["listing", asset, seller]` | units, price, updated_at |
| Reserve | `["reserve", asset]` | vault, bps, balance, withheld_total, slashed_total, released_total, slash_count |
| SlashRecord | `["slash", asset, index(u64 le)]` | amount, deviation_bps, at |
| 수익권 민트 | `["unit_mint", asset]` | Token-2022 민트 |
| 금고 | `["raise_vault", asset]` `["payout_vault", asset]` `["reserve_vault", asset]` | 청약 에스크로, 배당, 보증금 |

Asset 계정의 주요 필드:

| 묶음 | 필드 |
|---|---|
| 식별 | id, issuer, asset_type, name(≤96), location(≤96), doc_hash, doc_uri, docs[≤5](kind, hash) |
| 상태 | status (0 DRAFT, 1 OFFERING, 2 ISSUED, 3 CANCELLED, 4 REDEEMED), approved_at, issued_at, created_at |
| 청약 | offering_start/end, min_units, unit_price, total_units, retail_cap_units, units_requested, subscriber_count, alloc_num, alloc_den, escrow |
| 발행·대금 | units_sold, raised, raise_withdrawn, supply_checked_at, supply_checks |
| 검증 | verifiers[≤3], quorum, reporter, meter, tolerance_bps, metric_unit, report_count, last_period_end |
| 배분 | investor_share_bps, splits[≤3](recipient, bps, role), acc_per_unit(u128) |
| 누적 | total_metric_verified, co2_factor, total_co2_g, total_revenue_settled, total_to_investors |
| 만기 | maturity_at, redeemed_at, redemption_amount, units_retired |

모든 금액은 u64 정수, 중간 계산은 u128, 모든 산술은 `checked_*`이고 넘치면 `MathOverflow`로 거래가 실패합니다. 비율은 bps(1/10000), 1좌당 배당은 10¹² 배율 고정소수점(`PRECISION`)입니다.

## 6. 발행: 신고에서 배정까지

![발행 흐름](diagrams/issuance.png)

| 단계 | 명령 | 서명 | 검사 | 상태 변화 |
|---|---|---|---|---|
| 신고 | `create_asset` | 승인된 발행인 | 문자열 길이, 총량·가격 > 0, 서류 ≤5, 검증기관 1~3개 중복 없음, 1 ≤ 정족수 ≤ 검증기관 수, 허용 편차 ≤ 100%, 청약 종료 > 시작, 0 < 최소 수량 ≤ 총량, 만기 > 청약 종료, 투자자 몫 + 고정 몫 = 10000bps | Asset(DRAFT), 민트, 금고 생성 |
| 심사 | `approve_issuance` | 전자등록기관(registrar) | 서류 해시가 있어야 함(`MissingDocuments`) | OFFERING, 총량 고정 |
| 청약 | `subscribe(units)` | 승인된 투자자 | 기간 안, 일반투자자 누적 청약 ≤ 1인 한도 | 청약금 → raise_vault, Subscription 누적 |
| 마감 | `finalize_offering` | 누구나 | 기간이 끝났을 것 | ISSUED 또는 CANCELLED, 배정 비율 확정 |
| 배정 | `settle_subscription` | 누구나 | 한 번만(`AlreadySettled`) | 토큰 발행, 차액 환불, raised 증가 |
| 대사 | `attest_supply` | 전자등록기관 | 민트 공급량 = 판매 − 소각 | 대사 시각·횟수 기록 |
| 인출 | `withdraw_raise(amount)` | 발행인 | 0 < amount ≤ raised − raise_withdrawn | 모집 금고에서 발행인에게 |

마감과 배정의 계산:

```text
finalize_offering
  units_requested ≥ min_units → ISSUED
      alloc_num = min(units_requested, total_units)
      alloc_den = units_requested
  아니면 → CANCELLED

settle_subscription (청약자마다)
  allocated = floor(requested × alloc_num / alloc_den)   승인이 유지된 경우만, 아니면 0
  refund    = paid − allocated × unit_price
  allocated > 0 이면: thaw(투자자 ATA) → mint_to(allocated) → freeze
```

버림 나눗셈이라 배정 합계는 발행 수량을 넘지 않습니다. 예: 1,500좌 청약에 1,000좌 발행이면 각자 2/3씩 받고 나머지 청약금은 돌려받습니다. 마감 전에 보유 승인이 취소된 사람은 토큰 없이 전액 환불됩니다. 마감과 배정을 누구나 실행할 수 있게 한 것은 운영자가 특정 청약자의 처리를 미루지 못하게 하려는 것입니다.

## 7. 실적 검증: 세 겹

![실적 검증 흐름](diagrams/verification.png)

### 7.1 첫째 겹: 계량기 서명

상품마다 계량기 공개키가 `Asset.meter`에 등록됩니다. 계량기는 기간 실적마다 아래 101바이트에 Ed25519로 서명합니다.

| 오프셋 | 길이 | 내용 |
|---|---|---|
| 0 | 13 | 도메인 문자열 `pier-meter-v1` (다른 용도의 서명을 재사용하지 못하게) |
| 13 | 32 | asset 주소 (다른 상품의 실적으로 옮겨 쓰지 못하게) |
| 45 | 8 | period_start (i64 le) |
| 53 | 8 | period_end (i64 le) |
| 61 | 8 | metric (u64 le, Wh 또는 연료 kg) |
| 69 | 32 | data_hash (원본 계량 파일의 SHA-256) |

제출 거래에는 명령이 두 개 들어갑니다. 첫째는 솔라나 내장 Ed25519 서명 검증 프로그램(`Ed25519SigVerify111…`) 호출이고(SDK `meterSignatureInstruction`), 둘째가 `submit_report`입니다. 런타임이 첫째 명령에서 서명 자체를 검증하고, 틀리면 거래 전체가 실패합니다. Pier는 instructions sysvar에서 바로 앞 명령을 읽어 "누가 무엇에 서명했는지"를 확인합니다.

```text
require_meter_signature(ix_sysvar, asset.meter, message)
  current = load_current_index_checked(ix_sysvar);  current > 0         아니면 MeterSignatureMissing
  prev = load_instruction_at_checked(current − 1)
  prev.program_id == Ed25519SigVerify111…                                 아니면 MeterSignatureMissing
  prev.data[0] == 1 (서명 하나), 길이 ≥ 16                                아니면 MeterSignatureMismatch
  서명·공개키·메시지 instruction index == u16::MAX (같은 명령 안에 있음)
  data[pk_off .. pk_off+32]       == asset.meter                          다른 기기 키면 Mismatch
  data[msg_off .. msg_off+msg_len] == meter_message(asset, start, end, metric, data_hash)
                                                                          서명 뒤 값이 바뀌면 Mismatch
```

이어서 기간 규칙을 봅니다. `period_end > 지금`이면 `PeriodNotOver`, `period_start < last_period_end`이면 `PeriodOverlaps`입니다. 같은 기간을 두 번 내거나 미래 실적을 미리 내는 것이 막힙니다.

서명이 증명하는 것은 "그 계량기에서 나온 값"까지입니다. 계량기 자체를 조작하면 서명된 거짓 값이 나오므로 둘째 겹이 필요합니다.

### 7.2 둘째 겹: 설비와 무관한 자료로 다시 계산한 기준값

검증기관은 계량기 값을 보지 않고 공개 자료로 "그 기간에 나왔어야 할 값"을 따로 계산합니다(`adapters/`).

| 유형 | 계산 | 허용 편차 |
|---|---|---|
| 지붕 태양광 (`solar.ts`) | 기대 발전량(Wh) = Σ시간 용량kW × (일사량 W/m² ÷ 1000) × 성능비. 데모 설비 500kW, 성능비 0.8, 좌표 35.1N 128.85E. 수익 = kWh × 160원 | 10% |
| 선박 절감 장치 (`ship.ts`) | 기준 연료(kg) = 기준 kg/해리 × 거리 × (평균 속력 ÷ 기준 속력)². 기대 절감 = 기준 연료 × 계약 절감률 | 25% |

일사량은 Open-Meteo의 시간별 `shortwave_radiation`(실제 관측·예보)입니다. 같은 날 같은 자리의 일사량으로 계산하므로 날씨가 나빠 실제로 적게 나온 날은 기준값도 함께 낮아져 정상으로 통과합니다.

### 7.3 셋째 겹: 검증기관 3곳 중 2곳

```text
verify_report(reference, evidence_hash, evidence_uri)
  signer ∈ asset.verifiers                      아니면 NotAVerifier
  report.status == SUBMITTED                    아니면 WrongReportStatus
  이 기관이 이미 냈으면                          AlreadyAttested
  attestations.push(signer, reference)
  attestations 수 == quorum 이 되는 순간:
     refs = 기준값들 오름차순
     reference = refs[(n − 1) / 2]              n=2면 작은 쪽 → 부풀린 보고에 더 엄격
     deviation_bps = |metric − reference| × 10000 / reference
     deviation_bps ≤ tolerance_bps → VERIFIED, 아니면 FLAGGED
```

FLAGGED는 `resolve_report(approve, adjusted_metric, adjusted_revenue, evidence_hash)`로만 풉니다. 서명자는 첫 검증기관 계정과 remaining accounts의 서명자들이고, 그중 `asset.verifiers`에 속한 서로 다른 키가 정족수 이상이어야 합니다(`QuorumNotMet`).

- 고쳐 승인(`approve = true`): metric과 revenue를 기준값으로 바꾸고 VERIFIED. 처음 판정한 편차는 그대로 남아 보증금 몰수 근거가 됩니다.
- 반려(`approve = false`): REJECTED. 그 실적이 마지막이었다면 `last_period_end`를 되돌려 고친 실적을 다시 낼 수 있게 합니다.

## 8. 정산과 배당 회계

![정산 흐름](diagrams/settlement.png)

`settle_report`는 발행인이 VERIFIED 실적의 수익을 넣는 명령입니다. remaining accounts로 고정 몫 받는 사람들의 토큰 계정이 순서대로 오고, 보증금이 있으면 Reserve와 보증금 금고 두 개가 뒤에 붙습니다.

```text
settle_report (report.status == VERIFIED, units_sold > 0)
  operator = splits 중 role 0, 없으면 첫 번째
  for split in splits:
      amount = revenue × split.bps / 10000
      keep   = (보증금 있음 && split == operator) ? amount × reserve.bps / 10000 : 0
      amount − keep → 받는 사람(소유자·민트 일치 확인)
      keep          → reserve_vault,  reserve.balance += keep
  investor_amount = revenue − 고정 몫 합계 → payout_vault
  acc_per_unit   += investor_amount × 10¹² / units_sold
  total_metric_verified += metric
  total_co2_g          += metric × co2_factor / 1000
  total_revenue_settled, total_to_investors 누적
  report.status = SETTLED (같은 실적의 이중 정산 불가)
```

배당은 투자자 한 명 한 명에게 송금하지 않습니다. "1좌당 지금까지 쌓인 배당"(`acc_per_unit`) 하나만 올리고, 각자의 `Position`이 필요할 때 자기 몫을 계산합니다. 보유자가 몇 명이든 정산 비용이 같습니다.

```text
accrue(position)                      transfer·buy·retire·claim 직전에 항상 실행
  earned  = units × acc_per_unit / 10¹² − reward_debt
  pending += earned
  (좌수가 바뀐 뒤) reward_debt = units × acc_per_unit / 10¹²

claim
  accrue → pending을 payout_vault에서 보유자 계좌로 → claimed += pending, pending = 0
```

좌수가 바뀌기 직전에 양쪽을 먼저 확정하므로, 산 사람은 산 뒤 쌓인 배당만, 판 사람은 판 시점까지의 배당만 받습니다. 점검에는 "쌓인 배당 = 받은 배당 + 금고 잔액" 항목이 있습니다.

탄소감축량은 정산이 확정될 때만 더합니다. 태양광 `co2_factor` 459 g/kWh(외부감축사업 방법론 조정 전력 배출계수 0.45941 tCO2eq/MWh), 선박 3,114,000 g/t(IMO 중유 3.114 tCO2/t). 화면의 탄소 가치(EUA 84.6유로/t, KOC 29,400원/t)는 참고값이고 지급되지 않습니다.

## 9. 운용사 보증금

막기만 하면 운용사는 속여서 잃을 것이 없습니다. 보증금은 걸렸을 때 운용사가 실제로 돈을 잃게 만듭니다.

| 명령 | 서명 | 조건 | 동작 |
|---|---|---|---|
| `init_reserve(bps)` | 발행인 | bps ≤ 10000 | Reserve와 reserve_vault 생성. 데모 5000 (운용사 몫의 절반) |
| `settle_report` | 발행인 | 보증금 계정이 함께 오면 | 운용사 몫의 bps만큼 적립, `ReserveWithheld` |
| `slash_reserve(index)` | 누구나 | 아래 caught 조건, 실적당 한 번 | 부풀린 만큼을 보유자 전원에게 배당처럼 지급 |
| `release_reserve()` | 발행인 | 상품이 REDEEMED | 남은 잔액 반환 |

```text
caught  = status == REJECTED
       || (deviation_bps > tolerance_bps && verified_at > 0 && status ∈ {VERIFIED, SETTLED})
                                                   아니면 NotSlashable
penalty = min( revenue × min(deviation_bps, 10000) / 10000,  reserve.balance )
                                                   0이면 NothingToSlash
reserve_vault → payout_vault (penalty)
acc_per_unit += penalty × 10¹² / (units_sold − units_retired)
SlashRecord ["slash", asset, index] init → 같은 실적은 두 번 몰수 불가
```

업그레이드 호환: 보증금은 새 계정 종류(`Reserve`, `SlashRecord`)로만 더했고 기존 계정 구조는 그대로입니다. `settle_report`는 remaining accounts 개수가 "고정 몫 수 + 2"일 때만 보증금 경로를 타고(Reserve의 owner, asset, vault를 확인, 틀리면 `ReserveMismatch`), 아니면 예전과 같이 동작합니다. 그래서 이미 데이터가 쌓인 devnet 프로그램을 같은 주소에서 덮어쓸 수 있었습니다.

## 10. devnet 실제 사례 한 건

미음산단 태양광 1호의 11월 27일 실적입니다(판매 좌수 52,300좌, 허용 편차 10%).

| 순서 | 일 | 값 |
|---|---|---|
| 1 | 제출 | 1,959.98 kWh (metric 1,959,980 Wh), 수익 313,597원, 계량기 서명 확인 |
| 2 | 검증기관 A·B 대조 | 기준값 둘 다 1,318 kWh → reference 1,318,000 |
| 3 | 판정 | deviation = 641,980 × 10000 / 1,318,000 = 4,870bps (48.7%) > 1,000 → FLAGGED |
| 4 | 2곳이 고쳐 승인 | metric 1,318,000, revenue 1,318 × 160 = 210,880원 → VERIFIED |
| 5 | 보증금 몰수 | 210,880 × 4,870 / 10000 = 102,698원, 그때 잔액 40,026원이 상한 → 40,026원 (1좌당 약 0.765원) |
| 6 | 정산 | 운용사 몫 42,176원 중 21,088원 지급, 21,088원 보증금 적립, 투자자 몫 168,704원 |
| 7 | 배당 회계 | acc_per_unit += 168,704 × 10¹² / 52,300 = 3,225,697,896,749 (1좌당 약 3.226원). 1,610좌 보유자는 약 5,193원 |

같은 기록이 관제 화면의 "11. 27. 과다 보고: 운용사 보증금 40,026원을 투자자에게 지급"입니다.

## 11. 보유자 간 매매(동시결제)

![매매](diagrams/trade.png)

| 명령 | 서명 | 검사와 동작 |
|---|---|---|
| `list_units(units, price)` | 보유자 | 수량·가격 > 0, 상품 ISSUED, 매도자 승인, `units − locked − listed` 안에서 주문. `Listing` 생성·갱신, `Position.listed` 증가 |
| `cancel_listing` | 보유자 | listed 해제, Listing 닫기 |
| `buy_listing(units, max_price)` | 매수자 | 매수자 승인과 1인 한도, `listing.price ≤ max_price`(`PriceTooHigh`), 자기 주문 금지(`SelfTrade`) → 대금을 매수자가 매도자에게 `transfer_checked` → Asset PDA가 영구 위임으로 매도자 ATA를 풀고 수익권을 옮긴 뒤 다시 동결 → 양쪽 accrue |

대금과 수익권이 한 명령 안에서 움직이므로 하나라도 실패하면 둘 다 취소됩니다(DvP). 매도자는 주문만 내면 되고 체결 순간에 서명할 필요가 없습니다. `max_price`는 매수자가 확인한 뒤 주문 가격이 바뀌는 경우를 막습니다.

## 12. 이전, 처분제한, 강제 이전

- `transfer_units(units)`: 보유자 서명. 양쪽 승인, ISSUED, `units − locked − listed` 안, 받는 쪽 1인 한도. Asset PDA로 양쪽을 풀고 보유자 권한으로 `transfer_checked`, 다시 동결. 양쪽 accrue.
- `set_restriction(locked_units, reason_hash)`: 관리자. 질권·압류 수량을 `Position.locked`에 기록(≤ 보유 좌수). 걸린 수량은 이전·매도 불가.
- `force_transfer(units, reason_hash)`: 관리자. 법원 명령 같은 경우 보유자 서명 없이 영구 위임으로 이동. 받는 쪽도 승인 계좌여야 하고, 사유 해시가 `ForcedTransferReason` 이벤트로 남습니다.

## 13. 만기 상환과 소각

- `redeem_asset(final_amount)`: 발행인, `maturity_at` 이후(`NotMatured`). 마지막 금액(설비 잔존가치 등)을 `acc_per_unit`에 더하고 REDEEMED. 이후 실적 제출, 이전, 주문은 `WrongAssetStatus`.
- `retire_units`: 누구나, REDEEMED 뒤. accrue 후 영구 위임으로 해당 보유분을 burn, `units_retired` 증가. 받을 배당은 `pending`에 남아 `claim`으로 받습니다. 같은 보유분은 두 번 소각할 수 없습니다(`NothingToRetire`).
- `release_reserve`: 이 시점에야 남은 보증금이 운용사에 돌아갑니다.

## 14. 명령 26개 전체

| 묶음 | 명령 | 서명 | 핵심 검사 |
|---|---|---|---|
| 플랫폼 | `init_platform` | 관리자 | 한 번만 |
| | `set_issuer` | 관리자 | 발행인 승인·이름 |
| | `set_investor` | 보유 승인 권한자 | 승인 상태, 일반/전문 |
| 발행 | `create_asset` | 발행인 | 5장 표 참고 |
| | `approve_issuance` | 전자등록기관 | 서류 있음, DRAFT |
| | `subscribe` | 투자자 | 승인, 기간, 1인 한도 |
| | `finalize_offering` | 누구나 | 기간 종료 |
| | `settle_subscription` | 누구나 | 한 번만, 승인 유지 |
| | `attest_supply` | 전자등록기관 | 공급량 = 판매 − 소각 |
| | `withdraw_raise` | 발행인 | 인출 가능액 이내 |
| 이전 | `transfer_units` | 보유자 | 양쪽 승인, 처분제한·주문 제외, 한도 |
| | `set_restriction` | 관리자 | ≤ 보유 좌수 |
| | `force_transfer` | 관리자 | 받는 쪽 승인, 사유 해시 |
| 실적 | `submit_report` | 데이터 수집기 + 계량기 서명 | Ed25519 앞 명령, 기간 규칙 |
| | `verify_report` | 검증기관 | 등록 기관, 중복 금지, 정족수 시 판정 |
| | `resolve_report` | 검증기관 정족수 | FLAGGED, 서로 다른 서명자 수 |
| | `settle_report` | 발행인 | VERIFIED, 배분 계정 일치 |
| | `claim` | 보유자 | pending > 0 |
| 보증금 | `init_reserve` | 발행인 | 상품의 발행인 |
| | `slash_reserve` | 누구나 | caught, 실적당 한 번, 잔액 > 0 |
| | `release_reserve` | 발행인 | REDEEMED |
| 매매 | `list_units` | 보유자 | 가용 수량 |
| | `cancel_listing` | 보유자 | 자기 주문 |
| | `buy_listing` | 매수자 | 승인, 한도, 가격 한도, 자기 주문 금지 |
| 만기 | `redeem_asset` | 발행인 | 만기 도래, ISSUED |
| | `retire_units` | 누구나 | REDEEMED, 보유분 > 0 |

## 15. 이벤트와 오류

**이벤트 26종**(Anchor `emit!`, 거래 로그의 `Program data:`): IssuerSet, InvestorSet, AssetCreated, IssuanceApproved, Subscribed, OfferingFinalized, SubscriptionSettled, SupplyAttested, RestrictionSet, UnitsTransferred, ForcedTransferReason, ReportSubmitted, ReportAttested, ReportVerified, ReportResolved, ReportSettled, Claimed, ReserveInitialized, ReserveWithheld, ReserveSlashed, ReserveReleased, Listed, ListingCancelled, Traded, AssetRedeemed, UnitsRetired. 화면의 "실시간 기록"은 이 이벤트를 디코드해 만듭니다.

**오류 코드**(`PierError`)는 36개이고, 화면은 `app/src/errors.ts`에서 한국어 문장으로 바꿉니다. 주요한 것:

| 오류 | 언제 |
|---|---|
| InvestorNotApproved | 미승인 계좌의 청약·이전·매수 |
| RetailCapExceeded | 일반투자자 1인 한도 초과 |
| NotInOfferingWindow / OfferingNotEnded | 기간 밖 청약 / 기간 전 마감 |
| AlreadySettled | 같은 청약의 이중 배정 |
| UnitsLocked / UnitsListed | 처분제한·매도 주문 수량의 이전 |
| MeterSignatureMissing / MeterSignatureMismatch | 계량기 서명 없음 / 다른 키 또는 값 변조 |
| PeriodNotOver / PeriodOverlaps | 끝나지 않은 기간 / 겹치는 기간 |
| NotAVerifier / AlreadyAttested / QuorumNotMet | 검증기관 아님 / 중복 대조 / 정족수 미달 |
| WrongReportStatus | 검증 전 정산, 보류·반려 실적 정산, 이중 정산 |
| PriceTooHigh / SelfTrade | 가격 한도 초과 / 자기 주문 매수 |
| NotMatured / NothingToRetire | 만기 전 상환 / 이중 소각 |
| ReserveMismatch / NotSlashable / NothingToSlash | 다른 상품의 보증금 / 깨끗한 실적 몰수 / 잔액 없음 |
| SupplyMismatch / MissingDocuments | 총량 대사 불일치 / 서류 없는 심사 |

## 16. 클라이언트 구조

- **SDK** (`sdk/index.ts`): IDL(`sdk/pier.json`)로 만든 Anchor 클라이언트를 감싼 `PierClient`. 26개 명령, PDA 계산(`pda.*`), 계량기 메시지(`meterMessage`)와 Ed25519 명령 생성, 보증금이 있으면 `settleReport`가 보증금 계정을 자동으로 붙임.
- **데모 계량기 키** (`sdk/demo.ts`): `sha256("pier-demo-meter:<프로그램>:<자산 번호>")`를 시드로 한 Keypair. 시드 스크립트, 서버, 브라우저가 같은 키로 서명합니다. 실제 계량기는 기기 안에 키를 둡니다.
- **묶음 읽기** (`app/src/data.ts`, `api.ts`): 실적, 보유, 청약, 투자자 기록, 보증금은 `fetchMultiple`, 민트는 `getMultipleAccountsInfo`로 한 번에 읽습니다. 상품별 목록은 `memcmp`(offset 8 = asset)로 거릅니다.
- **활동 기록**: 프로그램 주소의 `getSignaturesForAddress` → `getTransaction` → 로그의 Anchor 이벤트 디코드. 확정된 거래는 메모리에 캐시합니다.
- **공개 RPC 대응** (`sdk/connection.ts`): 동시에 4개까지만 요청, 429·5xx는 간격을 늘리며 최대 12번 재시도, 거래 확정은 웹소켓 대신 1초 간격 상태 조회.
- **갱신** (`store.tsx`): devnet 30초, 로컬 15초마다 다시 읽고, `onLogs` 구독이 되면 새 거래가 보이는 즉시 다시 읽습니다.
- **계정 서버** (`server/index.ts`): `PIER_CLUSTER=devnet`이면 devnet, 공개 RPC가 막히면 `PIER_RPC_URL`로 다른 RPC 사용.
- **아이폰 앱** (`ios/`): SwiftUI, Swift Charts. `/api/state`를 디코드하고 `/api/<명령>`을 부릅니다. XCUITest 3개가 실제 청약·정산 거래를 보내며 확인합니다.

## 17. 빌드와 배포

| 항목 | 내용 |
|---|---|
| 프로그램 빌드 | Anchor 1.1, `opt-level = "s"`. devnet은 SIMD-0500 이후 SBPF v3만 새로 받으므로 Agave 4.4의 `cargo-build-sbf --arch v3`로 빌드 (671,416바이트) |
| devnet | 프로그램 계정 700,000바이트로 업그레이드 여유. 같은 주소에서 덮어쓰기(upgrade-in-place) |
| 업그레이드 원칙 | 기존 계정 레이아웃을 바꾸지 않고 새 계정 종류만 추가 |
| 데모 데이터 | `scripts/seed.ts`: 플랫폼, 역할, 투자자 승인, 상품 4개, 약 3주치 실적·정산, 부풀린 실적과 정정, 매도 주문 |
| 웹 | main에 올리면 GitHub Actions가 `VITE_CLUSTER=devnet`으로 빌드해 GitHub Pages에 배포 |
| 로컬 | `./scripts/demo.sh --reset` (로컬 검증 노드 + 데모 데이터 + 계정 서버 8787) |

자세한 명령은 [DEPLOY.md](DEPLOY.md)에 있습니다.

## 18. 보안 모델과 한계

**코드가 막는 것**: 미승인 계좌 보유, 직접 전송, 한도 초과, 기간 밖 행위, 이중 배정·정산·몰수·소각, 계량기 서명 위조·변조, 검증기관 한 곳의 단독 판정, 다른 상품 계정 끼워 넣기(시드·소유자·민트 확인), 산술 넘침.

**코드가 막지 못하는 것과 대응**

| 위험 | 대응 |
|---|---|
| 계량기 자체 조작 | 독립 기준값 대조로 정산이 막히고, 걸리면 보증금 몰수 |
| 검증기관 2곳의 담합 | 기관 선정·교체, 모든 기준값과 근거 해시를 체인에 공개 |
| 업그레이드 권한이 키 하나 | 실제 운영에서는 멀티시그로 옮겨야 함 |
| 데모 키가 저장소에 공개 | 체험용 설계. 실제로는 투자자는 자기 지갑, 기관은 각자 키 |
| 법적 권리 장부 | 제도상 허가형 원장(예탁원과 계좌관리기관 2곳 이상)이 맡는다고 전제. 솔라나는 실적 검증·정산·공시 층 |
| 공개 RPC 요청 제한 | 재시도와 요청 수 제한. 운영에서는 전용 RPC |

**데모에서 실제가 아닌 것**: 설비와 선박, 계량값과 항차 기록, 서류 내용, 테스트 원화, 기관·계량기 키. 태양광 일사량과 탄소 계수는 실제 자료입니다.

## 19. 점검 86개

`npm run test:local`은 깨끗한 로컬 노드를 띄우고 전체 흐름을 처음부터 돌리며 86개 항목을 확인합니다(`scripts/e2e.ts`). 대부분은 막혀야 할 것이 실제로 막히는지입니다.

- 발행: 심사 전 청약, 서류 없는 승인, 기간 밖 청약, 기간 전 마감, 초과 청약 안분배정과 환불, 미달 시 취소와 전액 환불, 자격 잃은 청약자 전액 환불, 이중 배정
- 보유: 미승인 지갑의 청약·이전, 일반투자자 한도, 직접 전송(동결), 처분제한 수량 이전, 권한 없는 심사·대사·강제 이전, 모집 금액 초과 인출
- 실적: 서명 없음, 다른 키, 서명 뒤 바뀐 값, 끝나지 않은·겹치는 기간, 1곳만의 대조로 정산, 1곳만의 정정, 중복 대조, 검증 전·보류·반려 실적 정산, 이중 정산
- 매매: 주문 수량의 이전, 가격 한도 초과, 미승인 매수, 자기 주문 매수
- 만기: 만기 전 상환, 상환 뒤 이전·주문·실적, 이중 소각
- 보증금: 발행인 아닌 개설, 50% 적립, 깨끗한 실적 몰수 거부, 반려·정정 실적 몰수, 이중 몰수 거부, 만기 전 반환 거부, 만기 후 반환
- 회계: 쌓인 배당 = 받은 배당 + 금고 잔액

아이폰 앱은 XCUITest 화면 테스트 3개(둘러보기, 투자자와 처리 흐름, 미승인 계좌 거부)로 확인합니다.
