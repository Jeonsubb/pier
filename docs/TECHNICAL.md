# 기술 문서: 솔라나 위에서 실물자산 수익권을 토큰으로 만드는 방법

[README로 돌아가기](../README.md) · [요약본: 구조와 규칙](ARCHITECTURE.md) · [배포](DEPLOY.md)

이 문서는 Pier가 솔라나에서 무엇을 어떻게 하는지 코드 수준까지 설명합니다. 숫자와 조건은 모두 `programs/pier/src/lib.rs`, `programs/pier/src/state.rs`, `sdk/`, `adapters/`에서 확인한 값입니다. 프로그램은 솔라나 devnet `FwWBN81X4shn1wL43XVMTetPEB1j8mQUqH1UPJbbKNU3`에 배포돼 있습니다.

## 목차

1. [전체 구성](#1-전체-구성)
2. [왜 솔라나인가](#2-왜-솔라나인가)
3. [토큰화 모델: Token-2022 수익권](#3-토큰화-모델-token-2022-수익권)
4. [온체인 계정(PDA)](#4-온체인-계정pda)
5. [발행: 신고에서 배정까지](#5-발행-신고에서-배정까지)
6. [실적 검증: 세 겹](#6-실적-검증-세-겹)
7. [정산과 배당 회계](#7-정산과-배당-회계)
8. [운용사 보증금](#8-운용사-보증금)
9. [devnet 실제 사례 한 건](#9-devnet-실제-사례-한-건)
10. [보유자 간 매매(동시결제)](#10-보유자-간-매매동시결제)
11. [이전, 처분제한, 강제 이전](#11-이전-처분제한-강제-이전)
12. [만기 상환과 소각](#12-만기-상환과-소각)
13. [명령 26개 전체](#13-명령-26개-전체)
14. [이벤트와 오류](#14-이벤트와-오류)
15. [클라이언트 구조](#15-클라이언트-구조)
16. [빌드와 배포](#16-빌드와-배포)
17. [보안 모델과 한계](#17-보안-모델과-한계)
18. [점검 86개](#18-점검-86개)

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

## 2. 왜 솔라나인가

| 필요한 것 | 솔라나에서 쓰는 기능 |
|---|---|
| 매일 정산(태양광)해도 비용이 남아야 함 | 거래 수수료가 낮고 확정이 빠름 |
| 승인 계좌만 보유, 플랫폼을 거쳐서만 이동 | Token-2022 확장(DefaultAccountState, PermanentDelegate)을 토큰 단계에서 강제 |
| 계량기 서명을 싸게 확인 | 런타임 내장 Ed25519 서명 검증 프로그램 + instructions sysvar |
| 색인 서버 없이 상품별 기록 찾기 | PDA: 시드만 알면 계정 주소를 누구나 계산 |
| 해외 발행으로의 확장 | DB증권과 솔라나 재단의 협약(2026.2)에 솔라나 기반 해외 STO 검토가 들어 있음 |

## 3. 토큰화 모델: Token-2022 수익권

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

## 4. 온체인 계정(PDA)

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

## 5. 발행: 신고에서 배정까지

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

## 6. 실적 검증: 세 겹

![실적 검증 흐름](diagrams/verification.png)

### 6.1 첫째 겹: 계량기 서명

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

### 6.2 둘째 겹: 설비와 무관한 자료로 다시 계산한 기준값

검증기관은 계량기 값을 보지 않고 공개 자료로 "그 기간에 나왔어야 할 값"을 따로 계산합니다(`adapters/`).

| 유형 | 계산 | 허용 편차 |
|---|---|---|
| 지붕 태양광 (`solar.ts`) | 기대 발전량(Wh) = Σ시간 용량kW × (일사량 W/m² ÷ 1000) × 성능비. 데모 설비 500kW, 성능비 0.8, 좌표 35.1N 128.85E. 수익 = kWh × 160원 | 10% |
| 선박 절감 장치 (`ship.ts`) | 기준 연료(kg) = 기준 kg/해리 × 거리 × (평균 속력 ÷ 기준 속력)². 기대 절감 = 기준 연료 × 계약 절감률 | 25% |

일사량은 Open-Meteo의 시간별 `shortwave_radiation`(실제 관측·예보)입니다. 같은 날 같은 자리의 일사량으로 계산하므로 날씨가 나빠 실제로 적게 나온 날은 기준값도 함께 낮아져 정상으로 통과합니다.

### 6.3 셋째 겹: 검증기관 3곳 중 2곳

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

## 7. 정산과 배당 회계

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

## 8. 운용사 보증금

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

## 9. devnet 실제 사례 한 건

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

## 10. 보유자 간 매매(동시결제)

![매매](diagrams/trade.png)

| 명령 | 서명 | 검사와 동작 |
|---|---|---|
| `list_units(units, price)` | 보유자 | 수량·가격 > 0, 상품 ISSUED, 매도자 승인, `units − locked − listed` 안에서 주문. `Listing` 생성·갱신, `Position.listed` 증가 |
| `cancel_listing` | 보유자 | listed 해제, Listing 닫기 |
| `buy_listing(units, max_price)` | 매수자 | 매수자 승인과 1인 한도, `listing.price ≤ max_price`(`PriceTooHigh`), 자기 주문 금지(`SelfTrade`) → 대금을 매수자가 매도자에게 `transfer_checked` → Asset PDA가 영구 위임으로 매도자 ATA를 풀고 수익권을 옮긴 뒤 다시 동결 → 양쪽 accrue |

대금과 수익권이 한 명령 안에서 움직이므로 하나라도 실패하면 둘 다 취소됩니다(DvP). 매도자는 주문만 내면 되고 체결 순간에 서명할 필요가 없습니다. `max_price`는 매수자가 확인한 뒤 주문 가격이 바뀌는 경우를 막습니다.

## 11. 이전, 처분제한, 강제 이전

- `transfer_units(units)`: 보유자 서명. 양쪽 승인, ISSUED, `units − locked − listed` 안, 받는 쪽 1인 한도. Asset PDA로 양쪽을 풀고 보유자 권한으로 `transfer_checked`, 다시 동결. 양쪽 accrue.
- `set_restriction(locked_units, reason_hash)`: 관리자. 질권·압류 수량을 `Position.locked`에 기록(≤ 보유 좌수). 걸린 수량은 이전·매도 불가.
- `force_transfer(units, reason_hash)`: 관리자. 법원 명령 같은 경우 보유자 서명 없이 영구 위임으로 이동. 받는 쪽도 승인 계좌여야 하고, 사유 해시가 `ForcedTransferReason` 이벤트로 남습니다.

## 12. 만기 상환과 소각

- `redeem_asset(final_amount)`: 발행인, `maturity_at` 이후(`NotMatured`). 마지막 금액(설비 잔존가치 등)을 `acc_per_unit`에 더하고 REDEEMED. 이후 실적 제출, 이전, 주문은 `WrongAssetStatus`.
- `retire_units`: 누구나, REDEEMED 뒤. accrue 후 영구 위임으로 해당 보유분을 burn, `units_retired` 증가. 받을 배당은 `pending`에 남아 `claim`으로 받습니다. 같은 보유분은 두 번 소각할 수 없습니다(`NothingToRetire`).
- `release_reserve`: 이 시점에야 남은 보증금이 운용사에 돌아갑니다.

## 13. 명령 26개 전체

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

## 14. 이벤트와 오류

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

## 15. 클라이언트 구조

- **SDK** (`sdk/index.ts`): IDL(`sdk/pier.json`)로 만든 Anchor 클라이언트를 감싼 `PierClient`. 26개 명령, PDA 계산(`pda.*`), 계량기 메시지(`meterMessage`)와 Ed25519 명령 생성, 보증금이 있으면 `settleReport`가 보증금 계정을 자동으로 붙임.
- **데모 계량기 키** (`sdk/demo.ts`): `sha256("pier-demo-meter:<프로그램>:<자산 번호>")`를 시드로 한 Keypair. 시드 스크립트, 서버, 브라우저가 같은 키로 서명합니다. 실제 계량기는 기기 안에 키를 둡니다.
- **묶음 읽기** (`app/src/data.ts`, `api.ts`): 실적, 보유, 청약, 투자자 기록, 보증금은 `fetchMultiple`, 민트는 `getMultipleAccountsInfo`로 한 번에 읽습니다. 상품별 목록은 `memcmp`(offset 8 = asset)로 거릅니다.
- **활동 기록**: 프로그램 주소의 `getSignaturesForAddress` → `getTransaction` → 로그의 Anchor 이벤트 디코드. 확정된 거래는 메모리에 캐시합니다.
- **공개 RPC 대응** (`sdk/connection.ts`): 동시에 4개까지만 요청, 429·5xx는 간격을 늘리며 최대 12번 재시도, 거래 확정은 웹소켓 대신 1초 간격 상태 조회.
- **갱신** (`store.tsx`): devnet 30초, 로컬 15초마다 다시 읽고, `onLogs` 구독이 되면 새 거래가 보이는 즉시 다시 읽습니다.
- **계정 서버** (`server/index.ts`): `PIER_CLUSTER=devnet`이면 devnet, 공개 RPC가 막히면 `PIER_RPC_URL`로 다른 RPC 사용.
- **아이폰 앱** (`ios/`): SwiftUI, Swift Charts. `/api/state`를 디코드하고 `/api/<명령>`을 부릅니다. XCUITest 3개가 실제 청약·정산 거래를 보내며 확인합니다.

## 16. 빌드와 배포

| 항목 | 내용 |
|---|---|
| 프로그램 빌드 | Anchor 1.1, `opt-level = "s"`. devnet은 SIMD-0500 이후 SBPF v3만 새로 받으므로 Agave 4.4의 `cargo-build-sbf --arch v3`로 빌드 (671,416바이트) |
| devnet | 프로그램 계정 700,000바이트로 업그레이드 여유. 같은 주소에서 덮어쓰기(upgrade-in-place) |
| 업그레이드 원칙 | 기존 계정 레이아웃을 바꾸지 않고 새 계정 종류만 추가 |
| 데모 데이터 | `scripts/seed.ts`: 플랫폼, 역할, 투자자 승인, 상품 4개, 약 3주치 실적·정산, 부풀린 실적과 정정, 매도 주문 |
| 웹 | main에 올리면 GitHub Actions가 `VITE_CLUSTER=devnet`으로 빌드해 GitHub Pages에 배포 |
| 로컬 | `./scripts/demo.sh --reset` (로컬 검증 노드 + 데모 데이터 + 계정 서버 8787) |

자세한 명령은 [DEPLOY.md](DEPLOY.md)에 있습니다.

## 17. 보안 모델과 한계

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

## 18. 점검 86개

`npm run test:local`은 깨끗한 로컬 노드를 띄우고 전체 흐름을 처음부터 돌리며 86개 항목을 확인합니다(`scripts/e2e.ts`). 대부분은 막혀야 할 것이 실제로 막히는지입니다.

- 발행: 심사 전 청약, 서류 없는 승인, 기간 밖 청약, 기간 전 마감, 초과 청약 안분배정과 환불, 미달 시 취소와 전액 환불, 자격 잃은 청약자 전액 환불, 이중 배정
- 보유: 미승인 지갑의 청약·이전, 일반투자자 한도, 직접 전송(동결), 처분제한 수량 이전, 권한 없는 심사·대사·강제 이전, 모집 금액 초과 인출
- 실적: 서명 없음, 다른 키, 서명 뒤 바뀐 값, 끝나지 않은·겹치는 기간, 1곳만의 대조로 정산, 1곳만의 정정, 중복 대조, 검증 전·보류·반려 실적 정산, 이중 정산
- 매매: 주문 수량의 이전, 가격 한도 초과, 미승인 매수, 자기 주문 매수
- 만기: 만기 전 상환, 상환 뒤 이전·주문·실적, 이중 소각
- 보증금: 발행인 아닌 개설, 50% 적립, 깨끗한 실적 몰수 거부, 반려·정정 실적 몰수, 이중 몰수 거부, 만기 전 반환 거부, 만기 후 반환
- 회계: 쌓인 배당 = 받은 배당 + 금고 잔액

아이폰 앱은 XCUITest 화면 테스트 3개(둘러보기, 투자자와 처리 흐름, 미승인 계좌 거부)로 확인합니다.
