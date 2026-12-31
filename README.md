<div align="center">

<img src="docs/images/logo.png" width="64" alt="Pier 로고">

# Pier

**검증을 통과한 실적만큼만 배당되는 부산 실물자산 토큰증권**

<a href="https://jeonsubb.github.io/pier"><b>라이브 데모</b></a> · <a href="https://jeonsubb.github.io/pier/#/live">부산 관제 화면</a> · <a href="https://youtu.be/am-QKzEpXBY">데모 영상</a> · <a href="https://youtu.be/nnQlyW3etq8">피칭 영상</a> · <a href="docs/Pier_%EC%86%8C%EA%B0%9C%EC%84%9C.pdf">소개서 PDF</a> · <a href="docs/TECHNICAL.md">기술 문서</a>

<img src="https://img.shields.io/badge/%EB%B6%80%EC%82%B0_%EB%B8%94%EB%A1%9D%EC%B2%B4%EC%9D%B8_%ED%95%B4%EC%BB%A4%ED%86%A4_2026-Track_1_Busan_RWA-1b4094?style=flat-square" alt="부산 블록체인 해커톤 2026 Track 1 Busan RWA">
<img src="https://img.shields.io/badge/Solana-devnet-3b86c9?style=flat-square&logo=solana&logoColor=white" alt="Solana devnet">
<img src="https://img.shields.io/badge/Anchor-Token--2022-3b86c9?style=flat-square&logo=rust&logoColor=white" alt="Anchor Token-2022">
<img src="https://img.shields.io/badge/%EC%9B%B9-React_%C2%B7_Vite-3b86c9?style=flat-square&logo=react&logoColor=white" alt="웹 React Vite">
<img src="https://img.shields.io/badge/iOS-SwiftUI-3b86c9?style=flat-square&logo=swift&logoColor=white" alt="iOS SwiftUI">

</div>

<br>

<img src="docs/images/live.jpg" alt="부산 관제 화면">

<p align="center"><sub>발표용 부산 관제 화면. 솔라나 devnet의 기록을 그대로 읽어 정산액, 투자자 배당, 검증 통과율, 탄소감축량을 보여 줍니다. 숫자는 모의 실적에서 나온 값입니다.</sub></p>

<br>

부산의 탄소감축 설비에서 나오는 수익을 1좌 1만 원 단위 토큰으로 나눠 파는 서비스입니다. 체험판에는 미음산단 물류창고 지붕 태양광과 벌크선 풍력 보조 추진 장치, 두 상품이 운용 중이고 청약과 심사 단계의 상품이 하나씩 더 있습니다.

배당의 근거인 실적은 돈을 받는 쪽이 내는 숫자라서 그대로 믿지 않습니다. 계량기 서명, 설비와 무관한 자료로 다시 계산한 기준값, 검증기관 3곳 중 2곳의 확인을 모두 통과한 실적만 정산되고, 부풀린 실적이 걸리면 운용사 보증금이 투자자에게 넘어갑니다. 신고부터 청약, 배정, 매매, 상환까지의 발행 절차는 솔라나 프로그램 명령 26개로 옮겨, 운영자의 재량이 아니라 코드가 규칙을 강제합니다.

## 화면

<table>
  <tr>
    <td align="center" width="25%"><img src="docs/images/home.jpg" alt="홈"><br><sub><b>홈</b><br>내 투자와 받을 배당</sub></td>
    <td align="center" width="25%"><img src="docs/images/overview2.jpg" alt="상품 개요"><br><sub><b>상품 개요</b><br>기간별 실적, 검증 이력, 보증금</sub></td>
    <td align="center" width="25%"><img src="docs/images/reports.jpg" alt="실적과 검증"><br><sub><b>실적·검증</b><br>보고값, 기준값, 편차</sub></td>
    <td align="center" width="25%"><img src="docs/images/scene.jpg" alt="검증 장면"><br><sub><b>검증 장면</b><br>일사량 기준과 계량기 곡선, 몰수 도장</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/images/offering.jpg" alt="청약"><br><sub><b>청약 중인 상품</b><br>청약률, 최소 모집, 마감</sub></td>
    <td align="center"><img src="docs/images/market.jpg" alt="매매"><br><sub><b>보유자 간 매매</b><br>매도 호가와 내 주문</sub></td>
    <td align="center"><img src="docs/images/reserve.jpg" alt="운용사 보증금"><br><sub><b>운용사 보증금</b><br>적립액과 몰수 기록</sub></td>
    <td align="center"><img src="docs/images/console.jpg" alt="기관 콘솔"><br><sub><b>기관 콘솔</b><br>역할별 할 일</sub></td>
  </tr>
</table>

<details>
<summary><b>데스크톱 화면</b></summary>
<br>
<img src="docs/images/desktop-home.jpg" alt="데스크톱 홈">
</details>

<details>
<summary><b>아이폰 앱 (SwiftUI, 시뮬레이터)</b></summary>
<br>
<table>
  <tr>
    <td align="center" width="25%"><img src="docs/screenshots/home.jpg" alt="아이폰 홈"><br><sub>홈</sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/product.jpg" alt="아이폰 상품"><br><sub>상품</sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/verify-scene.jpg" alt="아이폰 검증 장면"><br><sub>검증 장면</sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/dark-home.jpg" alt="아이폰 다크 모드"><br><sub>다크 모드</sub></td>
  </tr>
</table>
<sub>앱 색을 부산 시 색으로 바꾸기 전에 찍은 화면이라 지금 앱과 색이 다릅니다.</sub>
</details>

웹 화면은 [라이브 데모](https://jeonsubb.github.io/pier)에서 그대로 눌러 볼 수 있고, 같은 데이터를 보는 아이폰 앱(SwiftUI)도 저장소에 들어 있습니다. 전체 화면은 [화면 모음](docs/SCREENS.md)에 있습니다.

## 어떻게 믿나

실적 데이터는 돈을 받는 쪽이 냅니다. 그래서 세 겹으로 확인하고, 걸리면 운용사가 돈을 잃게 했습니다. 아래는 프로그램 안에서 실적 하나가 거치는 상태입니다.

```mermaid
%%{init: {"flowchart": {"rankSpacing": 36, "nodeSpacing": 28}}}%%
flowchart TD
  A["실적 제출<br/>계량기 서명 대조"] --> B["기준값 대조<br/>검증기관 2곳"]
  B -->|"허용 범위 안"| V["검증 통과"]
  B -->|"범위 밖"| F["확인 필요"]
  F -->|"2곳 서명으로 정정"| V
  F -->|"2곳 서명으로 반려"| R["반려"]
  V --> S["정산과 배당"]
  R --> K["보증금 몰수<br/>투자자에게 지급"]
  V -.->|"정정된 과다 보고"| K
```

| | 확인하는 것 | 막는 경우 |
|:--|:--|:--|
| **①&nbsp;계량기&nbsp;서명** | 설비 계량기의 기기 키(Ed25519)가 자산, 기간, 실적, 원본 해시에 서명했는지 | 서명이 없거나, 다른 키이거나, 서명 뒤 값이 바뀐 실적 |
| **②&nbsp;독립&nbsp;기준값** | 태양광은 그날 그 자리의 시간별 일사량(Open-Meteo), 선박은 항차 거리와 속력으로 다시 계산한 값과의 편차 | 편차가 허용 범위(태양광 10%, 선박 25%)를 넘는 실적 |
| **③&nbsp;검증기관&nbsp;2/3** | 기준값을 검증기관 2곳이 따로 냈는지, 정정과 반려에 2곳이 함께 서명했는지 | 한 곳만의 판단으로 확정하거나 고치는 것 |
| **운용사&nbsp;보증금** | 정산 때마다 운용사 몫의 절반을 금고에 적립 | 부풀린 만큼(정정 수익 × 편차, 잔액 한도)을 투자자에게 지급 |

> [!NOTE]
> **devnet에서 실제로 걸린 사례**: 11월 27일 태양광 실적이 1,959.98 kWh로 보고됐지만 검증기관 2곳의 기준값은 모두 1,318 kWh였습니다(편차 48.7%). 기준값으로 고쳐 승인된 뒤 부풀린 만큼인 102,698원을 물려야 했고, 그때 보증금 잔액 40,026원이 투자자에게 넘어갔습니다. [거래 보기](https://explorer.solana.com/tx/2qT75chexPehg1wXw2AvvqkT4XdFzJe7RNma99JYcwqNXg7a6nWad6jCUEouQqxBPRQ36YbG7LnSfseVGKDWLsjr?cluster=devnet)

## 구조

```mermaid
%%{init: {"flowchart": {"rankSpacing": 36, "nodeSpacing": 28}}}%%
flowchart TD
  WEB["웹, 관제 화면<br/>React · Pages"] --> API["api.ts + SDK<br/>거래 생성과 서명"]
  IOS["아이폰 앱<br/>SwiftUI"] --> SRV["계정 서버<br/>대신 서명"]
  SRV --> API
  API -->|"devnet RPC"| PRG["Pier 프로그램<br/>Anchor · Rust"]
  API --> ADP["기준값 계산<br/>adapters"]
  ADP --> MET["Open-Meteo<br/>일사량"]
  PRG -.->|"해시만 기록"| FILES["원본 자료<br/>계량 · 근거 · 서류"]
```

- **체인이 곧 백엔드**: 발행, 청약, 정산, 몰수의 규칙과 기록이 모두 Pier 프로그램 계정에 있습니다. 그래서 웹은 GitHub Pages의 정적 파일만으로 동작합니다.
- **웹은 브라우저가 직접 서명**합니다. 키를 갖지 않는 아이폰 앱만 같은 코드(`app/src/api.ts`)를 실행하는 계정 서버를 거칩니다.
- **무거운 원본은 체인 밖**에 둡니다. 계량 원본, 검증 근거, 서류는 파일로 두고 체인에는 SHA-256 해시만 남겨, 누구나 다시 계산해 대조할 수 있습니다.

<details>
<summary><b>폴더 구성</b></summary>

```text
programs/pier   솔라나 프로그램 (Anchor, Rust). 발행, 검증, 정산, 보증금, 매매, 상환
sdk             프로그램을 부르는 TypeScript 클라이언트
adapters        자산 유형별 대조 계산 (태양광, 선박)
app             웹 화면 (React, Vite). 투자자 화면, 기관 콘솔, 부산 관제 화면
ios             아이폰 앱 (SwiftUI, iOS 26)과 화면 테스트
server          계정 서버. 아이폰 앱 대신 서명
scripts         데모 데이터, 전체 흐름 점검, 실행 스크립트
docs            기술 문서, 도식, 소개서, 화면
```

</details>

## 토큰화 방식

| | |
|:--|:--|
| **토큰** | 상품마다 Token-2022 민트 하나. 소수점 0이라 1토큰 = 1좌 |
| **기본 동결** | `DefaultAccountState = Frozen`. 투자자 토큰 계정이 처음부터 얼어 있어 지갑끼리 직접 보낼 수 없습니다 |
| **영구 위임** | `PermanentDelegate = Asset PDA`. 상품 계정이 매매, 강제 이전, 소각 때 보유분을 옮깁니다 |
| **권한** | 민트·동결 권한도 Asset PDA. 개인 키가 없어 Pier 프로그램만 서명할 수 있습니다 |
| **이동** | Pier 명령 안에서만. 자격, 1인 한도, 처분제한, 주문 수량을 확인한 뒤 해동 → `transfer_checked` → 재동결 |
| **돈** | 청약금, 배당, 보증금은 Asset PDA가 가진 금고 세 개에. 배당은 1좌당 누적값 하나로 계산 |

<details>
<summary><b>한 상품의 일생 (서류 등록부터 만기 상환까지)</b></summary>
<br>

| 단계 | 누가 | 무슨 일이 일어나나 |
|:--|:--|:--|
| 1. 서류 등록 | 발행인 | 증권신고서 등 서류의 해시와 청약 조건, 계량기 키, 검증기관을 등록. 토큰은 0좌 |
| 2. 발행 심사 | 전자등록기관 역할 | 승인해야 청약이 열리고 발행 총량이 고정됨 |
| 3. 청약 | 투자자 | 승인된 계좌만, 기간 안에만. 청약금은 에스크로에 |
| 4. 마감·배정 | 누구나 | 미달이면 취소와 전액 환불, 넘치면 비례 배정과 차액 환불 |
| 5. 운용 | 계량기, 검증기관, 발행인 | 검증을 통과한 실적만 정산. 보유자끼리 동시결제로 매매 |
| 6. 만기 상환 | 발행인 | 마지막 금액을 좌수대로 나누고 소각. 남은 보증금은 이때 운용사에게 |

발행, 보유 자격, 배당 계산은 모든 자산이 같은 규칙을 씁니다. 자산마다 다른 것은 "실적을 무엇과 대조하느냐" 하나라서, 새 유형(예: 광안리 요트 투어)은 대조 계산(`adapters`)만 더하면 됩니다.
</details>

## devnet에서 잰 값

프로그램은 솔라나 devnet [`FwWBN81X4shn1wL43XVMTetPEB1j8mQUqH1UPJbbKNU3`](https://explorer.solana.com/address/FwWBN81X4shn1wL43XVMTetPEB1j8mQUqH1UPJbbKNU3?cluster=devnet)에 배포돼 있습니다.

| 실제 devnet 거래 (12월 9일) | 연산량 | 수수료 | 거래 |
|:--|--:|--:|:--|
| 실적 제출 `submit_report` (Ed25519 검증 포함) | 26,233 CU | 10,000 lamports | [보기](https://explorer.solana.com/tx/66QWX4Gt7ic8pcg3jZDzGtpsShRrCD1xt7SvrsaoGCfna5FPLHpsNL2m27j41gTddyYRvMzQsprxPYBxhDatvzz8?cluster=devnet) |
| 정산 `settle_report` | 41,770 CU | 5,000 lamports | [보기](https://explorer.solana.com/tx/4DeQWM2wjfadgmj5SpC7GDCVUzRUKA9SknvuGeArM2EgHfFaP5H1ccXV92HuY7QMLNw156kFUwkQvCJyAEy2TSCc?cluster=devnet) |
| 매수 `buy_listing` (대금 + 수익권 동시결제) | 67,297 CU | 5,000 lamports | [보기](https://explorer.solana.com/tx/rqy9vLPVrTvkK3LT3hzWibsSokkMi44rsk6gKJHdCgxBCJZQSseMPTEu1C3dvrUVf4LpYBt4tMeAVWY7rw69Vsv?cluster=devnet) |

<details>
<summary><b>거래 한 건이 처리되는 순서</b></summary>
<br>

1. 브라우저가 거래를 만들고 데모 키로 서명해 공개 RPC(`api.devnet.solana.com`)로 보냅니다.
2. RPC는 거래를 지금 차례의 리더 검증인에게 넘기고, 리더가 약 0.4초 슬롯 안에 Pier 프로그램을 실행합니다.
3. 한 거래 안의 명령은 전부 성공하거나 전부 취소됩니다. 매수 한 건에서 대금(SPL Token)과 수익권(Token-2022)이 함께 움직이는 이유입니다.
4. 화면은 confirmed(검증인 지분 2/3 투표, 보통 1초 안팎)를 확인한 뒤 계정을 다시 읽고, 거래 로그의 이벤트로 활동 기록을 만듭니다.

실적 제출 거래에는 런타임 내장 Ed25519 서명 검증 명령과 Pier `submit_report`가 함께 들어갑니다. Pier는 명령어 시스템 변수로 바로 앞 명령을 읽어, 계량기 공개키와 101바이트 메시지가 제출값과 같은지 대조합니다. 프로그램 계정 구조, 비용, 공개 RPC 제한, 메인넷과의 차이는 [기술 문서 2장](docs/TECHNICAL.md#2-solana-devnet에서-실제로-돌아가는-방식)에 있습니다.
</details>

## 직접 써 보기

설치 없이 [라이브 데모](https://jeonsubb.github.io/pier)에서 3분이면 둘러볼 수 있습니다. 모든 버튼이 솔라나 devnet에 실제 거래를 보냅니다.

1. **상품** 탭에서 청약 중인 상품을 골라 청약해 봅니다.
2. 운용 중인 태양광 1호의 **실적·검증** 탭에서 11월 27일을 눌러 보증금이 몰수된 장면을 봅니다.
3. **매매** 탭에서 다른 보유자의 매도 주문을 사 봅니다. 대금과 수익권이 한 거래로 오갑니다.
4. **기관 콘솔**의 데이터 수집기에서 "부풀린 실적 제출"을 누르고, 검증기관에서 대조해 정산이 막히는지 봅니다.

<details>
<summary><b>로컬에서 돌리기</b></summary>
<br>

Solana CLI, Anchor CLI, Node.js가 필요합니다. 아이폰 앱은 Xcode가 더 필요합니다.

```bash
npm install
anchor build                 # 프로그램과 IDL 빌드
./scripts/demo.sh --reset    # 로컬 노드, 데모 데이터, 계정 서버(http://127.0.0.1:8787)
npm run test:local           # 깨끗한 노드에서 전체 흐름 86개 항목 점검
```

점검은 정상 흐름과 함께 막혀야 할 경우가 실제로 막히는지 봅니다. 심사 전 청약, 미승인 지갑의 이전, 서명 뒤 바뀐 실적, 검증기관 1곳만의 정산, 프로그램을 거치지 않은 직접 전송, 깨끗한 실적의 보증금 청구 같은 것들입니다. devnet 빌드와 업그레이드는 [빌드와 배포](docs/DEPLOY.md)에 있습니다.
</details>

## 문서

| 문서 | 내용 |
|:--|:--|
| [기술 문서](docs/TECHNICAL.md) | devnet 동작과 실측값, 토큰 설계, 계정(PDA), 명령 26개, 계량기 서명, 정족수, 배당 회계, 보증금, 보안 모델 |
| [구조와 규칙](docs/ARCHITECTURE.md) | 계정과 시드, 계산식 요약 |
| [빌드와 배포](docs/DEPLOY.md) | 로컬 실행, SBPF v3 빌드, devnet 업그레이드, GitHub Pages |
| [소개서 PDF](docs/Pier_%EC%86%8C%EA%B0%9C%EC%84%9C.pdf) | 발표 장표 60쪽, 부록 포함 |
| [서비스 설명서](https://jeonsubb.github.io/pier/guide.html) | 도식과 계산기가 든 한 장짜리 설명서 |
| [화면 모음](docs/SCREENS.md) | 웹과 아이폰 화면 |

## 데모에서 실제가 아닌 것

> [!IMPORTANT]
> - 설비와 선박은 가상입니다. 계량값과 항차 기록은 모의 자료이고, 태양광 검증에 쓰는 **일사량만 실제 관측 자료**입니다.
> - 돈은 테스트 원화 토큰, 서류는 모의 서류입니다. 화면의 배당수익률은 모의 실적을 1년으로 환산한 값이며 수익을 보장하지 않습니다.
> - 투자자, 발행인, 검증기관, 계량기 역할은 저장소의 데모용 키가 대신합니다. 실제 운영에서는 각 기관이 자기 키를 갖고, 계량기는 기기 안에 키를 둡니다.
> - 탄소 가치는 배출권 시세로 환산한 참고값이며 지급되지 않습니다. 상품 사진은 같은 종류 설비의 참고 사진입니다.
> - 이 저장소의 토큰은 법적 권리 장부를 대신하지 않습니다. 법적 장부는 예탁원과 계좌관리기관이 참여하는 허가형 원장이 맡고, 솔라나는 실적 검증과 정산 기록을 맡는 구조를 전제로 했습니다.

<details>
<summary><b>출처</b></summary>
<br>

- 일사량: [Open-Meteo](https://open-meteo.com)
- 탄소 계수: 외부감축사업 온실가스 감축량 산정 방법론(태양광) 조정 전력 배출계수 0.45941 tCO2eq/MWh, IMO MEPC.308(73) 중유 탄소환산계수 3.114 tCO2/t
- 배출권 참고 가격: SK증권 Global Carbon Market Daily (2026.11.30)
- 지도: 통계청 행정구역 경계(2013), Natural Earth
- 로고: Simple Icons (도식 속 서비스 로고)
- 상품 사진: 위키미디어 공용, 크기만 줄여 사용
  - [부산신항 물류창고](https://commons.wikimedia.org/wiki/File:Pantos_Logistics_-_Busan_New_Port_Warehouse.jpg), Romlogistics, CC BY-SA 3.0
  - [지붕 태양광](https://commons.wikimedia.org/wiki/File:Dornbirn-Rhombergs_Fabrik-photovoltaic_systems-01ASD.jpg), Asurnipal, CC BY-SA 4.0
  - [로터 세일을 단 선박](https://commons.wikimedia.org/wiki/File:Norsepower_rotor_sails_modern_version_of_flettner_rotor.jpg), Wilsca, CC BY-SA 4.0
</details>

## 팀

<table>
<tr>
<td width="120" align="center"><img src="docs/images/dongbaek.png" width="90" alt="동백이"></td>
<td>

**팀 동백** · 부산대학교 정보컴퓨터공학부<br>
전동훈, 이영민, 권윤재, 임도균

부산 블록체인 해커톤 2026 Track 1 (Busan RWA) 출품작입니다. 서비스 안내를 맡은 캐릭터 동백이는 부산의 시화 동백에서 따왔습니다.

</td>
</tr>
</table>
