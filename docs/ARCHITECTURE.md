# 구조와 규칙

[README로 돌아가기](../README.md)

프로그램(`programs/pier`) 안에서 무엇이 어떻게 계산되는지 정리한 문서입니다. 그림과 함께 읽는 쪽이 편하면 [서비스 설명서](guide.html)를 내려받아 여세요.

- [전체 구성](#전체-구성)
- [수익권 토큰](#수익권-토큰)
- [발행: 청약과 배정](#발행-청약과-배정)
- [실적 검증](#실적-검증)
- [정산과 배당 회계](#정산과-배당-회계)
- [운용사 보증금](#운용사-보증금)
- [매매와 만기](#매매와-만기)
- [탄소감축량](#탄소감축량)
- [계정](#계정)
- [명령 26개](#명령-26개)
- [화면 쪽 구현](#화면-쪽-구현)

## 전체 구성

```mermaid
flowchart LR
  subgraph U["사용자"]
    WEB["웹 (React)"]
    IOS["아이폰 앱 (SwiftUI)"]
    LIVE["부산 관제 화면"]
  end
  subgraph S["서명과 조회"]
    API["api.ts, SDK"]
    SRV["계정 서버 (Node)"]
    ADP["검증 계산 (adapters)"]
  end
  subgraph C["솔라나 devnet"]
    PRG["Pier 프로그램"]
    UNIT["수익권 토큰 (Token-2022)"]
    KRW["정산용 토큰"]
  end
  METEO["Open-Meteo 일사량"]
  FILES["원본 자료 파일"]

  WEB --> API
  LIVE --> API
  IOS --> SRV
  SRV --> API
  API --> PRG
  ADP --> PRG
  ADP --> METEO
  PRG --> UNIT
  PRG --> KRW
  PRG -.->|"해시만 기록"| FILES
```

- 규칙과 상태는 모두 프로그램 계정에 있습니다. 웹은 브라우저에서 RPC로 바로 읽고 서명해 보내므로 서버가 필요 없습니다.
- 아이폰 앱은 키를 갖지 않습니다. 계정 서버가 같은 `app/src/api.ts`를 Node에서 실행해 대신 서명합니다.
- 계량 원본, 검증 근거, 서류 파일은 체인 밖에 두고 SHA-256 해시만 체인에 남깁니다.
- 체인에는 지갑 주소와 투자자 등급(승인 상태, 일반/전문)만 있고 실명 정보는 없습니다.

## 수익권 토큰

수익권은 Token-2022 토큰이고, 상품을 등록할 때 확장 두 가지를 켜서 만듭니다.

| 확장 | 설정 | 효과 |
|---|---|---|
| DefaultAccountState | Frozen | 모든 토큰 계정이 만들어질 때부터 동결. 지갑 간 직접 전송은 토큰 프로그램이 거부 |
| PermanentDelegate | Asset PDA | 상품 계정이 모든 보유분을 옮기거나 소각할 수 있음. 매매, 강제 이전, 소각에 사용 |

민트 권한과 동결 권한도 Asset PDA입니다. 그래서 토큰이 움직이는 길은 프로그램 명령뿐입니다. `transfer_units`는 한 명령 안에서 다음을 차례로 합니다.

1. 양쪽 보유 승인, 상품 상태(ISSUED), 처분제한·매도 주문 수량, 받는 쪽 1인 한도 확인
2. 양쪽 `Position`의 쌓인 배당을 먼저 확정
3. Asset PDA 서명으로 해동, `transfer_checked`, 다시 동결
4. `Position.units`와 `reward_debt` 갱신

조건이 하나라도 틀리면 거래 전체가 취소됩니다. 옮길 수 있는 수량은 `units − locked − listed`입니다.

## 발행: 청약과 배정

청약 단계에서는 토큰이 생기지 않습니다. 청약금만 상품의 모집 금고(`raise_vault`)로 들어갑니다.

```text
finalize_offering                         (기간이 끝난 뒤 누구나)
  units_requested ≥ min_units → ISSUED
      alloc_num = min(units_requested, total_units)
      alloc_den = units_requested
  아니면 → CANCELLED (모두 전액 환불 대상)

settle_subscription                       (청약자마다 한 번, 누구나)
  allocated = floor(requested × alloc_num / alloc_den)   승인이 유지된 경우만, 아니면 0
  refund    = paid − allocated × unit_price
```

버림 나눗셈이라 배정 합계가 발행 수량을 넘지 않습니다. `attest_supply`는 "민트 총발행량 = 판매 좌수 − 소각 좌수"일 때만 대사 기록을 남깁니다.

## 실적 검증

```mermaid
stateDiagram-v2
  [*] --> SUBMITTED: 계량기 서명 확인
  SUBMITTED --> VERIFIED: 2곳 대조, 편차 허용 범위 안
  SUBMITTED --> FLAGGED: 2곳 대조, 편차 큼
  FLAGGED --> VERIFIED: 2곳이 기준값으로 고쳐 승인
  FLAGGED --> REJECTED: 2곳이 반려
  VERIFIED --> SETTLED: settle_report
```

### 계량기 서명

계량기는 아래 101바이트에 Ed25519로 서명합니다.

| 도메인 `pier-meter-v1` | asset 주소 | 시작 (i64) | 끝 (i64) | 실적 (u64) | 원본 해시 (SHA-256) |
|---|---|---|---|---|---|
| 13 | 32 | 8 | 8 | 8 | 32 |

제출 거래에는 명령이 두 개 들어갑니다. 솔라나에 내장된 Ed25519 서명 검증 명령이 먼저, `submit_report`가 다음입니다. 프로그램은 instructions sysvar로 바로 앞 명령을 읽어 확인합니다.

```text
앞 명령의 프로그램이 Ed25519SigVerify111… 인가        아니면 MeterSignatureMissing
서명·공개키·메시지가 모두 그 명령 안에 있는가
공개키 == asset.meter                                 다른 기기 키면 MeterSignatureMismatch
메시지 == meter_message(asset, start, end, metric, data_hash)
                                                      서명 뒤 값이 바뀌면 MeterSignatureMismatch
```

끝나지 않은 기간(`period_end > 지금`)과 이미 낸 기간과 겹치는 실적(`period_start < last_period_end`)도 거부합니다.

### 독립 기준값

| 유형 | 계산 (`adapters`) | 허용 편차 |
|---|---|---|
| 지붕 태양광 | 기대 발전량 = Σ시간 용량kW × (일사량 W/m² ÷ 1000) × 성능비 | 10% |
| 선박 절감 장치 | 기준 연료 = 기준 kg/해리 × 거리 × (속력 ÷ 기준 속력)², 기대 절감 = 기준 연료 × 계약 절감률 | 25% |

일사량은 Open-Meteo의 시간별 `shortwave_radiation`입니다.

### 정족수

```text
verify_report(reference, evidence_hash, evidence_uri)   등록된 검증기관만, 기관당 한 번
정족수(데모 2)가 차면:
  reference = 정렬한 기준값의 가운데 값 refs[(n − 1) / 2]     2곳이면 작은 쪽
  deviation = |보고값 − reference| × 10000 / reference        bps
  deviation ≤ tolerance → VERIFIED, 아니면 FLAGGED
```

FLAGGED는 `resolve_report`로만 풀 수 있고, 정족수만큼의 검증기관이 같은 거래에 함께 서명해야 합니다. 반려된 실적이 마지막 실적이면 그 기간을 다시 열어 고친 실적을 낼 수 있게 합니다.

## 정산과 배당 회계

```text
settle_report                                    (발행인, VERIFIED인 실적만)
  고정 몫마다 amount = revenue × bps / 10000
      운용사 몫이고 보증금이 있으면 keep = amount × reserve.bps / 10000 → 보증금 금고
      amount − keep → 받는 사람
  investor_amount = revenue − 고정 몫 합계 → 배당 금고
  acc_per_unit   += investor_amount × 10^12 / 판매 좌수
  total_co2_g    += metric × co2_factor / 1000

accrue(position)                                 (이전·매매·소각·받기 직전에 항상)
  earned   = units × acc_per_unit / 10^12 − reward_debt
  pending += earned
```

투자자마다 송금하지 않고 1좌당 누적 배당 하나만 올립니다. 좌수가 바뀌기 직전에 양쪽 배당을 먼저 확정하므로 각자 보유한 기간만큼만 받습니다. 금액은 모두 정수(u64, 중간값 u128)와 checked 연산입니다.

## 운용사 보증금

| 명령 | 누가 | 조건과 동작 |
|---|---|---|
| `init_reserve(bps)` | 발행인 | 보증금 계정과 금고 개설. 데모는 5000bps (운용사 몫의 절반) |
| `settle_report` | 발행인 | 정산 때마다 운용사 몫(역할 0, 없으면 첫 몫)의 `bps`만큼 적립 |
| `slash_reserve(index)` | 누구나 | 반려됐거나, 편차를 넘었다가 고쳐 승인된 실적. 실적당 한 번 |
| `release_reserve()` | 발행인 | 상품이 REDEEMED가 된 뒤에만 남은 금액 반환 |

```text
penalty = min(revenue × min(deviation, 100%), reserve.balance)
acc_per_unit += penalty × 10^12 / (판매 좌수 − 소각 좌수)
SlashRecord ["slash", asset, index] 생성 → 같은 실적은 다시 몰수할 수 없음
```

보증금은 새 계정(`Reserve`, `SlashRecord`)으로만 더했습니다. `settle_report`는 보증금 계정 두 개가 뒤에 붙어 오면 적립하고, 없으면 그대로 동작합니다. 그래서 devnet 프로그램을 같은 주소에서 업그레이드할 수 있었습니다.

## 매매와 만기

- `list_units(units, price)`: 매도 주문. 그 수량은 `Position.listed`로 묶여 옮길 수 없습니다.
- `buy_listing(units, max_price)`: 사는 쪽 승인과 한도 확인, 가격이 `max_price` 이하인지 확인, 대금 송금, Asset PDA가 수익권 이동, 양쪽 배당 정리를 한 명령에서 합니다. 하나라도 실패하면 모두 취소됩니다. 자기 주문은 살 수 없습니다.
- `redeem_asset(final_amount)`: 발행인만, `maturity_at` 이후에만. 마지막 금액을 1좌당 누적 배당에 더하고 REDEEMED로 바꿉니다. 이후 실적 제출, 이전, 주문은 거부됩니다.
- `retire_units`: 누구나. 배당을 정리한 뒤 수익권을 소각합니다. 받을 돈은 남아 있다가 `claim`으로 받습니다.

## 탄소감축량

| 자산 | 실적 단위 | `co2_factor` | 근거 |
|---|---|---|---|
| 지붕 태양광 | Wh | 459 g/kWh | 외부감축사업 방법론(태양광) 조정 전력 배출계수 0.45941 tCO2eq/MWh |
| 선박 절감 장치 | 절감 연료 kg | 3,114,000 g/t | IMO 중유 탄소환산계수 3.114 tCO2/t |

정산이 확정될 때만 더하므로 보류되거나 반려된 실적은 들어가지 않습니다. 화면의 탄소 가치는 여기에 배출권 시세(EUA 84.6유로/t, KOC 29,400원/t, SK증권 Global Carbon Market Daily 2026.11.30)를 곱한 참고값이고 지급되지 않습니다.

## 계정

모두 PDA입니다. 시드만 알면 주소를 계산할 수 있어 색인 서버 없이 바로 읽습니다.

| 계정 | 시드 | 주요 필드 |
|---|---|---|
| Platform | `["platform"]` | admin, kyc_authority, registrar, asset_count |
| IssuerRecord | `["issuer", wallet]` | approved, name |
| InvestorRecord | `["investor", wallet]` | status, class, updated_at |
| Asset | `["asset", id]` | 발행인, 서류 해시(최대 5), 상태, 청약 기간, 최소 수량, 가격, 총량·판매·소각 좌수, 1인 한도, 배정 비율, 검증기관(최대 3)·정족수, 계량기 키, 만기, 허용 편차, 수익 배분, acc_per_unit, 누적 실적·탄소·정산액 |
| Position | `["position", asset, investor]` | units, locked, listed, reward_debt, pending, claimed |
| Subscription | `["subscription", asset, investor]` | requested, paid, allocated, refunded, settled |
| Report | `["report", asset, index]` | 기간, metric, revenue, data_hash, status, reference, attestations, deviation_bps, evidence_hash, 시각 |
| Listing | `["listing", asset, seller]` | units, price |
| Reserve | `["reserve", asset]` | vault, bps, balance, 적립·몰수·반환 합계 |
| SlashRecord | `["slash", asset, index]` | amount, deviation_bps, at |
| 수익권 민트 | `["unit_mint", asset]` | Token-2022, 소수점 0 |
| 금고 | `["payout_vault" \| "raise_vault" \| "reserve_vault", asset]` | 배당, 청약 에스크로, 보증금. Asset PDA 소유 |

상품 상태: DRAFT → OFFERING → ISSUED → REDEEMED, 미달이면 CANCELLED.

## 명령 26개

| 명령 | 서명하는 쪽 | 하는 일 |
|---|---|---|
| `init_platform` | 플랫폼 관리자 | 플랫폼, 보유 승인 권한자, 전자등록기관 역할 설정 |
| `set_issuer` | 플랫폼 관리자 | 자산을 등록할 수 있는 발행인 승인 |
| `set_investor` | 보유 승인 권한자 | 투자자의 보유 승인과 등급(일반, 전문) 기록 |
| `create_asset` | 발행인 | 자산과 서류 해시 등록, 청약 조건 설정, 수익권 토큰 생성 |
| `approve_issuance` | 전자등록기관 | 발행 심사 승인, 청약 개시 |
| `subscribe` | 투자자 | 청약 기간 중 청약, 청약금 에스크로 |
| `finalize_offering` | 누구나 | 기간 종료 후 마감: 발행 또는 취소, 배정 비율 확정 |
| `settle_subscription` | 누구나 | 청약자별 배정 수량 발행과 차액 환불 |
| `attest_supply` | 전자등록기관 | 토큰 총량과 장부 발행 수량 대사 기록 |
| `withdraw_raise` | 발행인 | 발행된 수량만큼의 대금 인출 |
| `transfer_units` | 보유자 | 승인된 보유자에게 이전 (처분제한·주문 수량 제외) |
| `set_restriction` | 플랫폼 관리자 | 질권·압류 같은 처분제한 등록과 해제 |
| `force_transfer` | 플랫폼 관리자 | 보유자 서명 없이 이전, 사유 해시 기록 |
| `submit_report` | 데이터 수집기 (+계량기 서명) | 기간별 실적과 수익 제출 |
| `verify_report` | 검증기관 | 기준값 제출. 정족수가 차면 편차 판정 |
| `resolve_report` | 검증기관 2곳 이상 | 보류된 실적을 반려하거나 고쳐 승인 |
| `settle_report` | 발행인 | 통과한 기간의 수익 정산, 보증금 적립 |
| `claim` | 보유자 | 쌓인 배당 수령 |
| `init_reserve` | 발행인 | 운용사 보증금 개설 |
| `slash_reserve` | 누구나 | 과다 보고로 걸린 실적만큼 보증금을 투자자에게 지급 |
| `release_reserve` | 발행인 | 만기 상환 뒤 남은 보증금 반환 |
| `list_units` | 보유자 | 매도 주문 (수량, 1좌 가격) |
| `cancel_listing` | 보유자 | 매도 주문 취소 |
| `buy_listing` | 투자자 | 매도 주문에서 매수. 대금과 수익권이 한 명령에서 이동 |
| `redeem_asset` | 발행인 | 만기 상환. 마지막 금액을 보유 좌수대로 배분 |
| `retire_units` | 누구나 | 상환 뒤 수익권 소각 |

## 화면 쪽 구현

- **SDK** (`sdk/index.ts`): IDL로 만든 Anchor 클라이언트를 감싼 `PierClient`. 명령, PDA 계산, 계량기 메시지와 Ed25519 검증 명령 생성을 제공합니다.
- **읽기**: 실적, 보유, 청약, 보증금은 `fetchMultiple`로 묶어 읽습니다. 활동 기록은 프로그램 주소의 최근 거래 로그에서 Anchor 이벤트를 디코드합니다.
- **공개 RPC 대응** (`sdk/connection.ts`): 동시에 보내는 요청 수를 제한하고, 429와 5xx는 간격을 늘려 가며 다시 시도하며, 거래 확정은 주기적으로 상태를 물어 확인합니다.
- **갱신**: devnet은 30초, 로컬은 15초마다 다시 읽고, 프로그램 로그 구독이 되면 새 거래가 보이는 즉시 다시 읽습니다.
- **아이폰 앱** (`ios/`): SwiftUI와 Swift Charts. 계정 서버의 `/api/state`를 읽고 `/api/<명령>`을 부릅니다.
