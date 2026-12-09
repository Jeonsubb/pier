<div align="center">

<img src="docs/icon.png" width="88" alt="Pier 앱 아이콘">

# Pier

검증을 통과한 실적만큼만 배당되는 부산 실물자산 토큰증권

[라이브 데모](https://jeonsubb.github.io/pier) · [부산 관제 화면](https://jeonsubb.github.io/pier/#/live) · [데모 영상](https://youtu.be/am-QKzEpXBY) · [피칭 영상](https://youtu.be/nnQlyW3etq8) · [소개서 PDF](docs/Pier_%EC%86%8C%EA%B0%9C%EC%84%9C.pdf) · [서비스 설명서](https://jeonsubb.github.io/pier/guide.html) · [기술 문서](docs/TECHNICAL.md)

![Solana Anchor 1.1.2](https://img.shields.io/badge/Solana-Anchor%201.1.2-9945FF?logo=solana&logoColor=white)
![SPL Token-2022](https://img.shields.io/badge/SPL-Token--2022-0A8F84)
![iOS 26](https://img.shields.io/badge/iOS-26-000000?logo=apple&logoColor=white)
![점검 86개](https://img.shields.io/badge/%EC%A0%90%EA%B2%80-86%EA%B0%9C-0A8F84)

</div>

<img src="docs/screenshots/live.jpg" alt="부산 관제 화면">

> 부산 블록체인 해커톤 2026, Track 1 Busan RWA 출품작입니다. 프로그램은 솔라나 devnet에 배포돼 있습니다: [`FwWBN81X4shn1wL43XVMTetPEB1j8mQUqH1UPJbbKNU3`](https://explorer.solana.com/address/FwWBN81X4shn1wL43XVMTetPEB1j8mQUqH1UPJbbKNU3?cluster=devnet)

## 한눈에

- **무엇을 파나**: 부산 탄소감축 설비(산단 물류창고 지붕 태양광, 부산항 선박의 연료절감 장치)의 수익권을 1좌 1만 원 단위 토큰으로 발행합니다. 보유 승인을 받은 계좌만 가질 수 있고, 프로그램을 거쳐야만 움직입니다.
- **무엇이 다른가**: 배당의 근거인 실적을 그대로 믿지 않습니다. 계량기 서명, 설비와 무관한 자료로 다시 계산한 기준값, 검증기관 3곳 중 2곳의 확인을 모두 거쳐야 돈이 나갑니다. 부풀린 것이 걸리면 운용사 보증금이 투자자에게 넘어갑니다.
- **어떻게 만들었나**: 토큰증권 발행 절차(서류 등록, 심사, 청약, 배정, 총량 대사, 매매, 상환)를 솔라나 프로그램 명령 26개로 옮겼습니다. 운영자의 재량이 아니라 코드가 규칙을 강제합니다.

## 기술 문서

[docs/TECHNICAL.md](docs/TECHNICAL.md)에 토큰 설계, 계정(PDA)과 시드, 명령 26개의 서명자와 검사, 계량기 서명 바이트 구조, 정족수·편차 계산, 배당 회계, 보증금, devnet 실제 사례 계산, 클라이언트 구조, 배포, 보안 모델을 도식과 함께 정리했습니다.

![전체 구성](docs/diagrams/architecture.png)

## Solana devnet에서 돌아가는 방식

![devnet에서 거래 한 건이 처리되는 순서](docs/diagrams/devnet-lifecycle.png)

- 웹은 서버 없이 브라우저가 거래를 만들고 데모 키로 서명해 공개 RPC(`api.devnet.solana.com`)로 보냅니다. RPC는 거래를 지금 차례의 리더 검증인에게 넘기고, 리더가 약 0.4초 슬롯 안에 실행합니다.
- Pier 프로그램은 BPF Upgradeable Loader가 관리하는 업그레이드 가능 프로그램입니다. 코드(SBPF v3, 671,416바이트)는 ProgramData 계정에 있고, 업그레이드해도 주소와 모든 상품·투자자 계정은 그대로입니다.
- 한 거래 안의 명령은 전부 성공하거나 전부 취소됩니다. 매수 한 건에서 대금(SPL Token)과 수익권(Token-2022)이 함께 움직이는 이유입니다.
- 화면은 confirmed(검증인 지분 2/3 투표, 보통 1초 안팎)를 기준으로 확정을 보고, 계정을 다시 읽어 갱신합니다.
- 실제 devnet 거래의 수수료는 서명 하나당 5,000 lamports, 연산량은 가장 무거운 매수도 67,297 CU였습니다. 측정값과 거래 링크는 [기술 문서 2장](docs/TECHNICAL.md#2-solana-devnet에서-실제로-돌아가는-방식)에 있습니다.

![거래 하나 안에서 일어나는 일](docs/diagrams/devnet-transaction.png)

## Solana에서 토큰화하는 방식

![수익권 토큰 설계](docs/diagrams/token.png)

- 상품마다 Token-2022 민트를 하나 만들고, 소수점 0으로 1토큰 = 1좌입니다.
- 확장 두 가지를 켭니다. **DefaultAccountState = Frozen**이라 투자자 토큰 계정은 처음부터 얼어 있어 지갑끼리 직접 보낼 수 없습니다. **PermanentDelegate = Asset PDA**라 상품 계정이 매매, 강제 이전, 소각 때 보유분을 옮길 수 있습니다.
- 민트 권한과 동결 권한도 Asset PDA입니다. PDA는 개인 키가 없어 Pier 프로그램만 서명할 수 있습니다.
- 그래서 토큰은 Pier 명령 안에서만 움직입니다. 명령은 자격, 1인 한도, 처분제한, 주문 수량을 확인한 뒤 "해동 → transfer_checked → 재동결"을 한 번에 합니다.
- 청약 시점에는 토큰이 없습니다. 마감 후 배정된 만큼만 찍히고(`mint_to`), 전자등록기관 역할이 토큰 총량과 장부 수량을 대사합니다.
- 돈(청약금, 배당, 보증금)은 Asset PDA가 소유한 금고 세 개에 있고, 배당은 1좌당 누적값(`acc_per_unit`) 하나로 계산해 보유자가 몇 명이든 정산 비용이 같습니다.

## 어떻게 믿나

실적 데이터는 돈을 받는 쪽이 냅니다. 그래서 세 겹으로 확인하고, 걸리면 물립니다.

| 겹 | 확인하는 것 | 막는 경우 |
|---|---|---|
| 1. 계량기 서명 | 설비 계량기의 기기 키(Ed25519)가 자산, 기간, 실적, 원본 해시에 서명했는지 | 서명이 없거나, 다른 키이거나, 서명 뒤 값이 바뀐 실적 |
| 2. 독립 기준값 | 태양광은 그날 그 자리의 시간별 일사량(Open-Meteo), 선박은 항차 거리와 속력으로 다시 계산한 값과의 편차 | 편차가 허용 범위(태양광 10%, 선박 25%)를 넘는 실적 |
| 3. 검증기관 2/3 | 기준값을 검증기관 2곳이 따로 냈는지, 정정과 반려에 2곳이 함께 서명했는지 | 한 곳만의 판단으로 확정하거나 고치는 것 |
| 운용사 보증금 | 정산 때마다 운용사 몫의 절반을 적립 | 부풀린 만큼(수익 × 편차, 잔액 한도)을 투자자에게 지급 |

```mermaid
stateDiagram-v2
  [*] --> SUBMITTED: 계량기 서명 확인
  SUBMITTED --> VERIFIED: 2곳 대조, 편차 허용 범위 안
  SUBMITTED --> FLAGGED: 2곳 대조, 편차 큼
  FLAGGED --> VERIFIED: 2곳이 기준값으로 고쳐 승인
  FLAGGED --> REJECTED: 2곳이 반려
  VERIFIED --> SETTLED: 정산, 배당과 보증금 적립
```

고쳐 승인되거나 반려된 실적은 누구나 보증금에 청구할 수 있습니다. devnet에서는 11월 27일 태양광 실적이 기준값보다 48.7% 높게 보고돼 보증금 40,026원이 투자자에게 넘어갔습니다. 계산식은 [구조와 규칙](docs/ARCHITECTURE.md#실적-검증)에 있습니다.

## 한 상품의 일생

| 단계 | 누가 | 무슨 일이 일어나나 |
|---|---|---|
| 1. 서류 등록 | 발행인 | 증권신고서, 투자설명서, 실사 보고서, 계약서의 해시와 청약 조건, 계량기 키, 검증기관을 등록합니다. 수익권 토큰은 0좌로 만들어집니다 |
| 2. 발행 심사 | 전자등록기관 역할 | 승인해야 청약이 열리고 발행 총량 상한이 고정됩니다 |
| 3. 청약 | 투자자 | 기간 안에 승인된 계좌만 청약합니다. 청약금은 에스크로에 있고 토큰은 아직 없습니다 |
| 4. 마감·배정 | 누구나 | 최소 모집에 못 미치면 취소하고 전액 환불합니다. 넘치면 청약 수량에 비례해 배정하고 차액을 환불합니다 |
| 5. 운용 | 계량기, 검증기관, 발행인 | 검증을 통과한 실적만 정산합니다. 투자자 몫은 보유 좌수대로 쌓이고, 보유자끼리는 대금과 수익권을 한 명령에서 주고받으며 사고팝니다 |
| 6. 만기 상환 | 발행인 | 마지막 금액을 좌수대로 나누고 수익권을 소각합니다. 남은 보증금은 이때 운용사에 돌아갑니다 |

발행, 보유 자격, 배당 계산은 모든 자산이 같은 규칙을 씁니다. 자산 유형마다 다른 것은 실적을 무엇과 대조하느냐뿐이라, 새 유형은 대조 계산(`adapters`)만 더하면 됩니다.

## 화면

아이폰 시뮬레이터에서 앱을 실제로 실행해 찍었습니다. 전체 화면은 [화면 모음](docs/SCREENS.md)에 있습니다.

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/home.jpg" width="150" alt="홈"><br><sub>홈</sub></td>
    <td align="center"><img src="docs/screenshots/issue-offer.jpg" width="150" alt="청약 중인 상품"><br><sub>청약 중인 상품</sub></td>
    <td align="center"><img src="docs/screenshots/issue-timeline.jpg" width="150" alt="발행 과정"><br><sub>발행 과정</sub></td>
    <td align="center"><img src="docs/screenshots/issue-docs.jpg" width="150" alt="서류 대조"><br><sub>서류 원문과 해시 대조</sub></td>
    <td align="center"><img src="docs/screenshots/my.jpg" width="150" alt="내 자산"><br><sub>내 자산</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/verify-scene.jpg" width="150" alt="검증 장면"><br><sub>일사량 기준과 계량기 기록</sub></td>
    <td align="center"><img src="docs/screenshots/console-held.jpg" width="150" alt="정산 보류"><br><sub>부풀린 실적은 정산 보류</sub></td>
    <td align="center"><img src="docs/screenshots/console-corrected.jpg" width="150" alt="보증금 지급"><br><sub>고쳐 승인하면 보증금이 투자자에게</sub></td>
    <td align="center"><img src="docs/screenshots/reserve.jpg" width="150" alt="운용사 보증금"><br><sub>운용사 보증금</sub></td>
    <td align="center"><img src="docs/screenshots/trust.jpg" width="150" alt="신뢰 이력"><br><sub>탄소 가치와 신뢰 이력</sub></td>
  </tr>
</table>

## 구성

```mermaid
flowchart LR
  WEB["웹 (React)"] --> API["api.ts, SDK"]
  IOS["아이폰 앱 (SwiftUI)"] --> SRV["계정 서버 (Node)"]
  SRV --> API
  API --> PRG["Pier 프로그램 (Anchor)"]
  ADP["검증 계산 (adapters)"] --> PRG
  ADP --> METEO["Open-Meteo 일사량"]
  PRG --> UNIT["수익권 토큰 (Token-2022)"]
  PRG --> KRW["정산용 토큰"]
```

규칙과 기록은 모두 프로그램 계정에 있습니다. 웹은 브라우저에서 devnet에 바로 붙어 서버가 필요 없고, 키를 갖지 않는 아이폰 앱만 계정 서버를 거칩니다.

```text
programs/pier   솔라나 프로그램 (Anchor, Rust). 발행, 검증, 정산, 보증금, 매매, 상환
sdk             프로그램을 부르는 TypeScript 클라이언트
adapters        자산 유형별 대조 계산 (태양광, 선박)
app             웹 화면 (React, Vite). 투자자 화면, 데모 콘솔, 부산 관제 화면
ios             아이폰 앱 (SwiftUI, iOS 26)과 화면 테스트
server          계정 서버. 아이폰 앱 대신 서명
scripts         데모 데이터, 전체 흐름 점검, 실행 스크립트
docs            문서, 소개서, 화면 캡처
```

| 문서 | 내용 |
|---|---|
| [구조와 규칙](docs/ARCHITECTURE.md) | 계정과 시드, 명령 26개, 계량기 서명, 정족수, 배당 회계, 보증금 계산식 |
| [빌드와 배포](docs/DEPLOY.md) | 로컬 실행, SBPF v3 빌드, devnet 업그레이드, 데모 데이터, GitHub Pages |
| [화면 모음](docs/SCREENS.md) | 투자자, 발행, 검증, 데모 콘솔, 어두운 화면 |
| [소개서 PDF](docs/Pier_%EC%86%8C%EA%B0%9C%EC%84%9C.pdf) | 발표 장표 25쪽 |
| [서비스 설명서](docs/guide.html) | 도식과 계산기가 든 한 장짜리 HTML. 내려받아 열거나 [미리보기](https://jeonsubb.github.io/pier/guide.html)로 봅니다 |

## 직접 돌려 보기

가장 빠른 길은 [라이브 데모](https://jeonsubb.github.io/pier)입니다. 설치 없이 청약, 매수, 실적 제출과 대조, 부풀린 실적 보류까지 눌러 볼 수 있습니다.

로컬에서 돌리려면 Solana CLI, Anchor CLI, Node.js가 필요합니다. 아이폰 앱은 Xcode가 더 필요합니다.

```bash
npm install
anchor build                 # 프로그램과 IDL 빌드
./scripts/demo.sh --reset    # 로컬 노드, 데모 데이터, 계정 서버(http://127.0.0.1:8787)
npm run test:local           # 깨끗한 노드에서 전체 흐름 86개 항목 점검
```

점검은 정상 흐름과 함께 막혀야 할 경우가 실제로 막히는지 봅니다. 몇 가지만 들면 이렇습니다.

- 심사 전 청약, 기간 밖 청약, 미승인 지갑의 청약과 이전, 일반투자자 한도 초과
- 초과 청약의 안분배정과 차액 환불, 최소 모집 미달 시 전액 환불, 같은 청약의 이중 배정
- 계량기 서명이 없거나 서명 뒤 바뀐 실적, 검증기관 1곳만의 대조로 정산
- 프로그램을 거치지 않은 직접 전송, 처분제한이나 매도 주문에 걸린 수량의 이전
- 깨끗한 실적의 보증금 청구, 같은 실적의 이중 청구, 만기 전 보증금 반환

devnet 빌드와 업그레이드, 아이폰 앱 테스트는 [빌드와 배포](docs/DEPLOY.md)에 있습니다.

## 데모에서 실제가 아닌 것

- 설비와 선박은 가상입니다. 계량값과 항차 기록은 모의 자료이고, 설비 용량과 단가는 가정값입니다.
- 태양광 검증에 쓰는 일사량은 실제 관측·예보 자료입니다.
- 돈은 테스트 원화 토큰이고 서류는 모의 서류입니다. 화면의 배당수익률은 모의 실적을 1년으로 환산한 값이며 수익을 보장하지 않습니다.
- 투자자, 발행인, 검증기관, 전자등록기관, 계량기 역할은 저장소의 데모용 키(`app/src/demo/keys.json`, `sdk/demo.ts`)가 대신합니다. 그래서 라이브 데모에서는 누구나 어느 역할이든 눌러 볼 수 있습니다. 실제 운영에서는 각 기관이 자기 키를 갖고, 계량기는 기기 안에 키를 둡니다.
- 탄소 가치는 배출권 시세로 환산한 참고값이며 지급되지 않습니다.
- 상품 사진은 같은 종류 설비의 참고 사진이며 실제 현장이 아닙니다.
- 이 저장소의 수익권 토큰은 법적 권리 장부를 대신하지 않습니다. 실제 발행에서는 제도가 정한 장부가 따로 있고, 체인은 실적 검증과 정산 기록을 맡는 구조를 전제로 했습니다.

## 출처

- 일사량: [Open-Meteo](https://open-meteo.com)
- 탄소 계수: 외부감축사업 온실가스 감축량 산정 방법론(태양광) 조정 전력 배출계수 0.45941 tCO2eq/MWh, IMO MEPC.308(73) 중유 탄소환산계수 3.114 tCO2/t
- 배출권 참고 가격: SK증권 Global Carbon Market Daily (2026.11.30)
- 지도: 통계청 행정구역 경계(2013), Natural Earth
- 상품 사진: 위키미디어 공용에 공개된 사진을 크기만 줄여 썼습니다.
  - [부산신항 물류창고](https://commons.wikimedia.org/wiki/File:Pantos_Logistics_-_Busan_New_Port_Warehouse.jpg), Romlogistics, CC BY-SA 3.0
  - [지붕 태양광](https://commons.wikimedia.org/wiki/File:Dornbirn-Rhombergs_Fabrik-photovoltaic_systems-01ASD.jpg), Asurnipal, CC BY-SA 4.0
  - [로터 세일을 단 선박](https://commons.wikimedia.org/wiki/File:Norsepower_rotor_sails_modern_version_of_flettner_rotor.jpg), Wilsca, CC BY-SA 4.0

## 팀

팀 동백, 부산대학교 정보컴퓨터공학부: 전동훈, 이영민, 권윤재, 임도균
