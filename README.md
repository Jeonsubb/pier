<div align="center">

<img src="docs/icon.png" width="88" alt="Pier 앱 아이콘">

# Pier

부산의 실물자산에 조각으로 투자하고,<br>
검증을 통과한 실적만큼 배당을 받는 서비스

![Solana Anchor 1.1.2](https://img.shields.io/badge/Solana-Anchor%201.1.2-9945FF?logo=solana&logoColor=white)
![SPL Token-2022](https://img.shields.io/badge/SPL-Token--2022-0A8F84)
![iOS 26](https://img.shields.io/badge/iOS-26-000000?logo=apple&logoColor=white)
![SwiftUI Liquid Glass](https://img.shields.io/badge/SwiftUI-Liquid%20Glass-0A84FF?logo=swift&logoColor=white)

</div>

> 부산 블록체인 해커톤 2026, Busan RWA 트랙 출품작입니다.

**라이브 데모** https://jeonsubb.github.io/pier (솔라나 devnet에 바로 붙습니다) · **발표용 관제 화면** https://jeonsubb.github.io/pier/#/live · **프로그램** [`FwWBN81X4shn1wL43XVMTetPEB1j8mQUqH1UPJbbKNU3`](https://explorer.solana.com/address/FwWBN81X4shn1wL43XVMTetPEB1j8mQUqH1UPJbbKNU3?cluster=devnet)

## 목차

- [화면](#화면)
- [무엇을 하나](#무엇을-하나)
- [실적을 어떻게 믿나](#실적을-어떻게-믿나)
- [수익권 토큰과 이전 규칙](#수익권-토큰과-이전-규칙)
- [구성](#구성)
- [실행](#실행)
- [점검](#점검)
- [데모에서 실제가 아닌 것](#데모에서-실제가-아닌-것)
- [출처](#출처)

## 화면

### 부산 관제 화면 (웹, 솔라나 devnet)

<img src="docs/screenshots/live.jpg" alt="부산 관제 화면">

체인에 새 기록이 생기면 지도 위 그 자리가 한 번 깜빡입니다. 누적 정산액, 투자자 배당, 검증 통과율, 탄소감축량과 최근 정산의 돈 흐름을 함께 보여 줍니다.

### 실적 검증 장면과 운용사 보증금

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/verify-scene.jpg" width="180" alt="검증 장면"><br><sub>그날 일사량으로 다시 계산한 기준과 계량기 기록</sub></td>
    <td align="center"><img src="docs/screenshots/console-corrected.jpg" width="180" alt="고쳐 승인과 보증금"><br><sub>고쳐 승인하면 보증금이 투자자에게</sub></td>
    <td align="center"><img src="docs/screenshots/reserve.jpg" width="180" alt="운용사 보증금"><br><sub>운용사 보증금과 몰수 기록</sub></td>
    <td align="center"><img src="docs/screenshots/trust.jpg" width="180" alt="신뢰 이력"><br><sub>탄소 가치(참고)와 신뢰 이력</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/ship-scene.jpg" width="180" alt="선박 검증"><br><sub>항차 연료를 거리·속력으로 다시 계산</sub></td>
    <td align="center"><img src="docs/screenshots/buy-sending.jpg" width="180" alt="체인 확인"><br><sub>서명, 전송, 확정</sub></td>
    <td></td><td></td>
  </tr>
</table>

아이폰 시뮬레이터에서 실제로 실행해 찍은 화면입니다.

### 투자자

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/home.jpg" width="180" alt="홈"><br><sub>홈</sub></td>
    <td align="center"><img src="docs/screenshots/products.jpg" width="180" alt="상품 목록"><br><sub>상품 목록</sub></td>
    <td align="center"><img src="docs/screenshots/product.jpg" width="180" alt="상품 상세"><br><sub>상품 상세</sub></td>
    <td align="center"><img src="docs/screenshots/my.jpg" width="180" alt="내 자산"><br><sub>내 자산</sub></td>
  </tr>
</table>

### 발행 과정

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/issue-offer.jpg" width="180" alt="청약 중인 상품"><br><sub>청약 중: 청약률과 최소 모집</sub></td>
    <td align="center"><img src="docs/screenshots/issue-orderConfirm.jpg" width="180" alt="청약 확인"><br><sub>청약금은 마감까지 에스크로</sub></td>
    <td align="center"><img src="docs/screenshots/issue-timeline.jpg" width="180" alt="발행 과정"><br><sub>서류 등록부터 운용까지</sub></td>
    <td align="center"><img src="docs/screenshots/issue-docs.jpg" width="180" alt="서류 원문 대조"><br><sub>서류 원문과 체인 해시 대조</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/issue-mySubs.jpg" width="180" alt="청약 내역"><br><sub>청약 내역과 배정 결과</sub></td>
    <td align="center"><img src="docs/screenshots/issue-console.jpg" width="180" alt="전자등록기관"><br><sub>전자등록기관: 심사 승인, 총량 대사</sub></td>
    <td></td><td></td>
  </tr>
</table>

### 상품 상세

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/performance.jpg" width="180" alt="실적"><br><sub>기간별 실적과 기준값</sub></td>
    <td align="center"><img src="docs/screenshots/payouts.jpg" width="180" alt="배당"><br><sub>배당 내역</sub></td>
    <td align="center"><img src="docs/screenshots/verification.jpg" width="180" alt="검증"><br><sub>실적별 검증 단계</sub></td>
    <td align="center"><img src="docs/screenshots/info.jpg" width="180" alt="정보"><br><sub>수익 배분과 발행 정보</sub></td>
  </tr>
</table>

### 청약

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/order-quantity.jpg" width="180" alt="수량 입력"><br><sub>수량 입력</sub></td>
    <td align="center"><img src="docs/screenshots/order-confirm.jpg" width="180" alt="주문 확인"><br><sub>주문 확인</sub></td>
    <td align="center"><img src="docs/screenshots/order-done.jpg" width="180" alt="청약 완료"><br><sub>청약 완료</sub></td>
    <td align="center"><img src="docs/screenshots/order-refused.jpg" width="180" alt="청약 거부"><br><sub>보유 승인이 없는 계좌는 거부</sub></td>
  </tr>
</table>

### 검증과 정산

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/console.jpg" width="180" alt="데모 콘솔"><br><sub>데모 콘솔: 기관별 역할 실행</sub></td>
    <td align="center"><img src="docs/screenshots/console-held.jpg" width="180" alt="정산 보류"><br><sub>부풀린 실적은 정산 보류</sub></td>
    <td align="center"><img src="docs/screenshots/news.jpg" width="180" alt="소식"><br><sub>검증 현황과 소식</sub></td>
    <td align="center"><img src="docs/screenshots/claimed.jpg" width="180" alt="배당 수령"><br><sub>배당 수령</sub></td>
  </tr>
</table>

### 어두운 화면

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/dark-home.jpg" width="180" alt="홈 (어두운 화면)"><br><sub>홈</sub></td>
    <td align="center"><img src="docs/screenshots/dark-product.jpg" width="180" alt="상품 상세 (어두운 화면)"><br><sub>상품 상세</sub></td>
    <td align="center"><img src="docs/screenshots/dark-performance.jpg" width="180" alt="실적 (어두운 화면)"><br><sub>실적</sub></td>
    <td align="center"><img src="docs/screenshots/dark-my.jpg" width="180" alt="내 자산 (어두운 화면)"><br><sub>내 자산</sub></td>
  </tr>
</table>

## 무엇을 하나

발행 과정은 토큰증권 제도의 절차(증권신고 → 발행 심사 → 청약 → 배정 → 고객계좌 기재 → 총량 검증)를 그대로 따릅니다.

1. **서류 등록** 승인받은 발행인이 자산을 등록하면서 증권신고서, 투자설명서, 실사·감정 보고서, 신탁·운영 계약서의 해시를 남깁니다. 이 단계의 자산은 "심사 대기"입니다.
2. **발행 심사** 전자등록기관 역할의 키가 심사를 승인해야 청약이 열립니다. 서류가 없으면 승인할 수 없고, 승인과 함께 발행 총량 상한이 고정됩니다.
3. **청약** 정해진 기간에만 받습니다. 청약금은 에스크로에 보관되고, 이 단계에서는 토큰이 하나도 만들어지지 않습니다. 일반투자자는 1인당 한도가 있습니다.
4. **마감·배정** 기간이 끝나면 누구나 마감을 실행할 수 있습니다. 최소 모집 수량에 못 미치면 발행이 취소되고 전액 환불됩니다. 넘으면 발행하고, 초과 청약이면 안분배정한 뒤 차액을 환불합니다. 마감 전에 자격을 잃은 청약자는 전액 환불됩니다.
5. **운용** 설비 실적은 그 설비 계량기의 서명이 있어야 제출됩니다. 제출되면 검증기관 3곳 중 2곳이 독립 자료로 계산한 기준값을 따로 내고, 프로그램이 그 중앙값과 대조합니다. 편차가 허용 범위를 넘으면 정산이 막힙니다. 통과한 기간의 수익만 정해진 비율로 나뉘고, 투자자 몫은 보유 좌수에 비례해 쌓입니다. 정산된 실적만큼 탄소감축량도 누적됩니다.

6. **만기 상환** 만기가 되면 발행인이 마지막 금액(설비 잔존가치 등)을 넣고, 이 금액은 보유 좌수대로 배분됩니다. 그 뒤 수익권은 소각되고, 받을 배당은 그대로 남습니다.

운용 중에는 보유자끼리 매도 주문을 내고 살 수 있습니다. 대금과 수익권이 한 명령 안에서 함께 움직여, 하나라도 실패하면 둘 다 취소됩니다(동시결제). 사는 쪽의 자격과 한도도 똑같이 확인합니다. 전자등록기관 역할은 토큰 총량과 장부상 발행 수량이 같은지 대사하고 그 기록을 남깁니다. 질권이나 압류 같은 처분제한이 걸린 수량과 매도 주문에 걸린 수량은 다른 곳으로 옮길 수 없습니다.

발행, 보유 자격, 배당 계산은 모든 자산이 같은 규칙을 씁니다. 자산 유형마다 다른 것은 실적을 무엇으로 대조하느냐뿐이라, 새 유형은 대조 계산(`adapters`)만 추가하면 됩니다.

## 실적을 어떻게 믿나

설비가 보고한 값을 그대로 정산하지 않습니다. 검증기관이 설비와 무관한 자료로 기준값을 따로 계산하고, 프로그램이 두 값을 비교합니다.

| 유형 | 보고값 | 기준값 | 허용 편차 |
|---|---|---|---|
| 지붕 태양광 | 계량기 발전량 | 그날 현장의 시간별 일사량으로 계산한 기대 발전량 (Open-Meteo) | 10% |
| 선박 절감 장치 | 항차별 연료 절감량 | 항차 거리와 속력으로 다시 계산한 기준 소모량 x 계약 절감률 | 25% |

- 편차가 허용 범위 안이면 정산할 수 있습니다. 넘으면 "확인 필요" 상태가 되고, 검증기관이 반려하거나 고친 값으로 승인하기 전에는 정산이 되지 않습니다.
- 끝나지 않은 기간이나 이미 보고한 기간과 겹치는 기간은 프로그램이 받지 않습니다. 같은 날이나 같은 항차를 두 번 정산할 수 없습니다.
- 실적마다 원본 자료의 해시가 함께 기록됩니다.
- 실적은 설비 계량기의 기기 키가 서명한 값만 받습니다. 솔라나의 Ed25519 서명 검증 명령이 같은 거래 안에 있어야 하고, 프로그램이 그 서명의 키와 서명된 내용(자산, 기간, 실적, 원본 해시)이 제출값과 같은지 확인합니다. 중간에서 값을 바꾸면 거부됩니다.
- 기준값은 검증기관 3곳 중 2곳이 따로 내야 확정되고, 확인 필요 건을 고쳐 승인하거나 반려할 때도 2곳이 함께 서명해야 합니다.
- **운용사 실적 보증금**: 정산 때마다 운용사 몫의 일부(데모는 절반)를 보증금으로 묶어 둡니다. 허용 편차를 넘어 고쳐 승인되거나 반려된 실적은 누구나 보증금에 청구할 수 있고, 과다 보고한 만큼(정정 수익 × 편차, 보증금 잔액 한도)이 투자자에게 보유 좌수대로 넘어갑니다. 같은 실적은 한 번만 청구되고, 남은 보증금은 만기 상환 뒤에만 운용사에 돌아갑니다. 부풀리면 막히는 데서 그치지 않고 운용사가 돈을 잃습니다.
- **신뢰 이력**: 자산과 발행인마다 검증 통과율, 평균 편차, 확인 필요·반려 건수, 보증금 청구액을 체인 기록에서 계산해 보여 줍니다.
- **탄소 가치(참고)**: 정산된 감축량에 참고 가격을 곱해 보여 줍니다. 선박은 EU 배출권(EUA), 태양광은 국내 외부사업 감축실적(KOC) 가격을 씁니다(SK증권 Global Carbon Market Daily, 2026.11.30). 배당으로 지급되는 돈은 아닙니다.
- 정산된 실적에 자산별 계수를 곱한 탄소감축량이 체인에 누적됩니다. 태양광은 외부감축사업 방법론(태양광)의 조정 전력 배출계수 0.45941 tCO2eq/MWh, 선박은 IMO 중유 탄소환산계수 3.114 tCO2/t를 씁니다.
- 자산의 서류 파일(`app/public/data/docs`)은 누구나 내려받아 체인에 기록된 해시와 대조할 수 있습니다.

## 수익권 토큰과 이전 규칙

- 수익권은 Token-2022 토큰입니다. 계좌가 기본 동결(DefaultAccountState)이라 지갑에서 직접 보낼 수 없고, 프로그램의 `transfer_units`를 거쳐야만 움직입니다.
- 프로그램은 받는 쪽이 보유 승인을 받았는지, 일반투자자 한도를 넘지 않는지 확인합니다. 전문투자자는 한도가 없고, 승인이 취소된 보유자는 더 옮길 수 없습니다.
- 법원 명령이나 키 분실처럼 보유자 서명을 받을 수 없을 때에 한해 플랫폼 관리자가 옮길 수 있습니다(PermanentDelegate). 이때 사유의 해시가 함께 기록됩니다.
- 배당은 1좌당 누적 금액으로 계산합니다. 수익권을 옮기기 전에 양쪽의 배당을 먼저 정리하므로, 옮긴 뒤에도 각자 보유한 기간만큼만 받습니다.

## 구성

| 폴더 | 내용 |
|---|---|
| `programs/pier` | 솔라나 프로그램 (Anchor). 등록, 발행, 실적 제출과 검증, 정산, 배당 |
| `sdk` | 프로그램을 부르는 TypeScript 클라이언트 |
| `adapters` | 자산 유형별 대조 계산 (태양광, 선박) |
| `server` | 계정 서버. 앱의 요청을 받아 투자자를 대신해 서명 |
| `ios` | 아이폰 앱 (SwiftUI, iOS 26) |
| `app` | 웹 콘솔. 같은 계정 서버를 쓰는 브라우저 화면 |
| `scripts` | 데모 데이터, 전체 흐름 점검, 실행 스크립트 |
| `docs` | README에 쓰는 화면 캡처 |

### 프로그램 명령

| 명령 | 서명하는 쪽 | 하는 일 |
|---|---|---|
| `init_platform` | 플랫폼 관리자 | 플랫폼, 보유 승인 권한자, 전자등록기관 역할 설정 |
| `set_issuer` | 플랫폼 관리자 | 자산을 등록할 수 있는 발행인 승인 |
| `set_investor` | 보유 승인 권한자 | 투자자의 보유 승인과 등급(일반, 전문) 기록 |
| `create_asset` | 발행인 | 자산과 서류 해시 등록, 청약 기간과 최소 모집 수량 설정, 수익권 토큰 생성 |
| `approve_issuance` | 전자등록기관 | 발행 심사 승인, 청약 개시 |
| `subscribe` | 투자자 | 청약 기간 중 청약, 청약금 에스크로 |
| `finalize_offering` | 누구나 | 기간 종료 후 마감: 발행 또는 취소, 배정 비율 확정 |
| `settle_subscription` | 누구나 | 청약자별 배정 수량 발행과 차액 환불 |
| `attest_supply` | 전자등록기관 | 토큰 총량과 장부 발행 수량 대사 기록 |
| `withdraw_raise` | 발행인 | 발행된 수량만큼의 대금 인출 |
| `init_reserve` | 발행인 | 운용사 실적 보증금 개설 (정산 때 적립할 비율) |
| `slash_reserve` | 누구나 | 과다 보고로 걸린 실적을 보증금에 청구해 투자자에게 지급 |
| `release_reserve` | 발행인 | 만기 상환 뒤 남은 보증금 반환 |
| `list_units` | 보유자 | 매도 주문 (수량, 1좌 가격) |
| `cancel_listing` | 보유자 | 매도 주문 취소 |
| `buy_listing` | 투자자 | 매도 주문에서 매수. 대금과 수익권이 한 명령에서 이동 |
| `redeem_asset` | 발행인 | 만기 상환. 마지막 금액을 보유 좌수대로 배분 |
| `retire_units` | 누구나 | 상환 뒤 수익권 소각 |
| `transfer_units` | 보유자 | 승인된 보유자에게 이전 (처분제한 수량 제외) |
| `set_restriction` | 플랫폼 관리자 | 질권·압류 같은 처분제한 등록과 해제 |
| `force_transfer` | 플랫폼 관리자 | 보유자 서명 없이 이전, 사유 기록 |
| `submit_report` | 데이터 수집기 (+계량기 서명) | 기간별 실적과 수익 제출 |
| `verify_report` | 검증기관 | 기준값 제출. 정족수가 차면 편차 판정 |
| `resolve_report` | 검증기관 2곳 이상 | 보류된 실적을 반려하거나 고쳐 승인 |
| `settle_report` | 발행인 | 통과한 기간의 수익 정산 |
| `claim` | 보유자 | 쌓인 배당 수령 |

## 실행

Solana CLI, Anchor CLI, Node.js, Xcode가 필요합니다. Solana CLI 3.1.10과 Agave 4.4.2, Anchor CLI 1.1.2, Node 26, Xcode 26.6에서 확인했습니다.

```bash
npm install
anchor build                 # 프로그램과 IDL 빌드 (로컬 노드용 SBPF v0)
./scripts/demo.sh --reset    # 로컬 노드, 데모 데이터, 계정 서버를 켭니다
```

devnet은 SIMD-0500 이후 SBPF v3로 빌드한 프로그램만 새로 배포할 수 있습니다. Agave 4.4 이상의 도구로 v3를 빌드해 배포합니다.

```bash
cargo-build-sbf --arch v3 --tools-version v1.57 --manifest-path programs/pier/Cargo.toml --sbf-out-dir target/deploy-v3
solana program deploy target/deploy-v3/pier.so --program-id target/deploy/pier-keypair.json --max-len 700000 -u devnet
RPC_URL=https://api.devnet.solana.com npx tsx scripts/seed.ts
```

스크립트를 켜 둔 채로 Xcode에서 `ios/Pier.xcodeproj`를 열고 시뮬레이터로 실행합니다. 웹 콘솔은 http://127.0.0.1:8787 입니다.

- 다음부터는 `./scripts/demo.sh`만 실행하면 이전 데이터로 이어서 켜집니다.
- 실제 아이폰에서 볼 때는 앱의 전체 탭 > 연결 설정에서 계정 서버 주소를 맥의 IP로 바꿉니다.
- 앱의 전체 탭 > 데모 콘솔에서 데이터 수집기, 검증기관, 발행인, 플랫폼 운영자 역할을 직접 실행해 볼 수 있습니다.

## 점검

```bash
npm run test:local
```

깨끗한 로컬 노드를 띄워 전체 흐름 86개 항목을 확인합니다. 정상 흐름과 함께, 막혀야 하는 경우가 실제로 막히는지 봅니다.

- 승인받지 않은 발행인의 등록, 승인받지 않은 지갑의 청약과 이전
- 심사 전 청약, 서류 없는 심사 승인, 청약 기간 밖의 청약, 기간 종료 전 마감
- 초과 청약의 안분배정과 차액 환불, 최소 모집 미달 시 발행 취소와 전액 환불, 마감 전에 자격을 잃은 청약자의 전액 환불, 같은 청약의 이중 배정
- 처분제한 수량의 이전, 전자등록기관이 아닌 키의 심사와 총량 대사
- 계량기 서명이 없거나, 다른 키의 서명이거나, 서명 뒤 값이 바뀐 실적
- 검증기관 1곳만의 대조로 정산, 1곳만의 서명으로 정정 승인, 같은 기관의 중복 대조
- 매도 주문에 걸린 수량의 이전, 가격 한도를 넘는 매수, 미승인 지갑의 매수, 자기 주문 매수
- 만기 전 상환, 발행인이 아닌 키의 상환, 상환 뒤 이전·주문·실적 제출, 같은 보유분의 이중 소각
- 깨끗한 실적의 보증금 청구, 같은 실적의 이중 청구, 상환 전 보증금 반환, 발행인이 아닌 키의 보증금 개설
- 일반투자자 한도 초과, 프로그램을 거치지 않은 직접 전송
- 끝나지 않은 기간과 겹치는 기간의 실적 제출
- 검증 전 정산, 같은 실적의 이중 정산, 보류되거나 반려된 실적의 정산
- 권한 없는 강제 이전, 모집 금액을 넘는 인출
- 쌓인 배당과 수령한 배당의 합계 일치

아이폰 앱은 화면 테스트 3개로 확인합니다. `./scripts/demo.sh`가 켜져 있어야 하고, 실제로 청약과 정산 거래를 보냅니다.

```bash
xcodebuild test -project ios/Pier.xcodeproj -scheme Pier \
  -destination 'platform=iOS Simulator,name=iPhone 17 Pro'
```

## 데모에서 실제가 아닌 것

- 설비와 선박은 가상입니다. 계량값과 항차 기록은 모의 자료이고, 설비 용량과 단가는 가정값입니다.
- 태양광 검증에 쓰는 일사량은 실제 관측·예보 자료입니다.
- 화면의 배당수익률은 모의 실적을 1년으로 환산한 값이며 수익을 보장하지 않습니다.
- 돈은 테스트 원화 토큰입니다.
- 프로그램은 솔라나 devnet에 배포돼 있습니다(`FwWBN81X4shn1wL43XVMTetPEB1j8mQUqH1UPJbbKNU3`). 웹 데모는 브라우저에서 devnet에 바로 붙습니다.
- 앱은 키를 갖지 않고, 계정 서버가 투자자를 대신해 서명합니다. 투자자, 발행인, 검증기관 계정은 저장소에 든 데모용 키(`app/src/demo/keys.json`)를 씁니다. 계량기 키도 데모용으로 자산마다 하나씩 정해진 방식으로 만들어 씁니다(`sdk/demo.ts`). 실제 계량기는 기기 안에 키를 둡니다. 실제 운영에서는 각 기관이 자기 키를 갖습니다.
- 상품 사진은 같은 종류 설비의 참고 사진이며 실제 현장이 아닙니다.
- 이 저장소의 수익권 토큰은 법적 권리 장부를 대신하지 않습니다. 실제 발행에서는 제도가 정한 장부가 따로 있고, 체인은 실적 검증과 정산 기록을 맡는 구조를 전제로 했습니다.

## 출처

- 일사량: [Open-Meteo](https://open-meteo.com)
- 상품 사진: 위키미디어 공용에 공개된 사진을 크기만 줄여 사용했습니다. 모두 CC BY-SA 4.0입니다.
  - [지붕 태양광](https://commons.wikimedia.org/wiki/File:Messukeskuksen_aurinkopaneelit_.jpg), Messut1
  - [지붕 태양광](https://commons.wikimedia.org/wiki/File:Dornbirn-Rhombergs_Fabrik-photovoltaic_systems-01ASD.jpg), Asurnipal
  - [로터 세일을 단 선박](https://commons.wikimedia.org/wiki/File:Norsepower_rotor_sails_modern_version_of_flettner_rotor.jpg), Wilsca
