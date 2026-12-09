import { Mascot } from "../visual/Mascot";
import { config, explorerUrl } from "../chain";
import { timeOfDay } from "../format";
import { Icon, IconName } from "../icons";
import { shortWallet } from "../model";
import { useEffect, useRef, useState } from "react";
import { go, useRoute, useStore } from "../store";
import { Card, Chip, CloseButton, InfoRow, Screen, SectionHeader, Sheet, TopBar } from "../ui";

/** The one place that says what is not real here. Opens the guide at that section. */
export function TrialLine({ variant = "inline" }: { variant?: "inline" | "strip" }) {
  return (
    <button className={`trial-line ${variant}`} onClick={() => go("/more/guide?about=trial")}>
      <span className="trial-badge">체험판</span>
      <span>테스트 원화 · 설비와 계량값은 모의 자료</span>
      <Icon name="chevronRight" size={11} stroke={2.8} />
    </button>
  );
}

/** Who is signed in, top right. Tapping it opens the account switcher. */
export function AccountChip() {
  const { state, switching } = useStore();
  const [open, setOpen] = useState(false);
  const account = state?.account;
  return (
    <>
      <button className="account-chip" onClick={() => setOpen(true)} aria-haspopup="dialog" data-testid="account-chip">
        {switching ? <span className="spinner small" /> : <span className="account-chip-avatar">{account?.label.slice(0, 1) ?? ""}</span>}
        <span className="account-chip-text">
          <strong>{account ? `${account.label} 님` : "계좌"}</strong>
          {account && <small className={state?.portfolio.approved ? "" : "warn"}>{account.status}</small>}
        </span>
      </button>
      {open && <AccountSheet onClose={() => setOpen(false)} />}
    </>
  );
}

export function AccountSheet({ onClose }: { onClose: () => void }) {
  const { state, accountId, switchAccount } = useStore();
  return (
    <Sheet size="medium" onClose={onClose} title="체험 계정 전환" trailing={<CloseButton onClick={onClose} />}>
      <div className="sheet-scroll" style={{ padding: "4px 12px 24px" }}>
        <p className="caption-13 dim" style={{ padding: "0 8px 8px" }}>
          체험판에서는 투자자 네 명의 계좌를 바꿔 가며 볼 수 있어요. 보유 승인이 없는 계좌는 청약과 매수가 거부됩니다.
        </p>
        {(state?.accounts ?? []).map((a) => (
          <button
            key={a.id}
            className="list-button"
            data-testid={`account-${a.id}`}
            onClick={() => {
              onClose();
              switchAccount(a.id);
            }}
          >
            <span className="avatar small">{a.label.slice(0, 1)}</span>
            <span className="grow align-start">
              <strong>{a.label}</strong>
              <small style={{ color: a.approved ? "var(--dim)" : "var(--warn)" }}>
                {a.status} · 계좌 {shortWallet(a.wallet)}
              </small>
            </span>
            {a.id === accountId && <Icon name="check" size={18} stroke={2.6} className="brand" />}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

export function More() {
  const { state } = useStore();
  const [switching, setSwitching] = useState(false);
  const account = state?.account;
  return (
    <Screen header={<TopBar title="전체" />}>
      {account && (
        <Card>
          <div className="profile">
            <span className="avatar">{account.label.slice(0, 1)}</span>
            <div className="grow min0">
              <p className="baseline-row" style={{ alignItems: "center" }}>
                <strong className="profile-name">{account.label} 님</strong>
                <Chip text={account.status} tone={state?.portfolio.approved ? "brand" : "warn"} />
              </p>
              <p className="caption-13 dim" style={{ marginTop: 4 }}>계좌 {shortWallet(account.wallet)}</p>
            </div>
            <button className="pill pill-soft" data-testid="switch-account" onClick={() => setSwitching(true)}>
              전환
            </button>
          </div>
        </Card>
      )}
      <SectionHeader title="서비스" />
      <Card pad={8}>
        <MenuRow icon="book" title="서비스 안내" detail="발행부터 배당까지" onClick={() => go("/more/guide")} />
        <MenuRow icon="globe" title="부산 관제 화면" detail="지도와 실시간 기록" onClick={() => go("/live")} />
        <MenuRow icon="sliders" title="기관 콘솔" detail="발행인·검증기관 등" onClick={() => go("/console")} testId="open-console" />
      </Card>
      <SectionHeader title="정보" />
      <Card pad={8}>
        <MenuRow icon="key" title="연결 정보" detail={state?.network ?? "연결 전"} onClick={() => go("/more/connection")} />
        <MenuRow icon="photo" title="사진·지도 출처" onClick={() => go("/more/credits")} />
      </Card>
      <TrialLine />
      {switching && <AccountSheet onClose={() => setSwitching(false)} />}
    </Screen>
  );
}

function MenuRow({ icon, title, detail, onClick, testId }: { icon: IconName; title: string; detail?: string; onClick: () => void; testId?: string }) {
  return (
    <button className="menu-row" onClick={onClick} data-testid={testId}>
      <span className="menu-icon">
        <Icon name={icon} size={18} stroke={1.9} />
      </span>
      <span className="grow align-start menu-title">{title}</span>
      {detail && <span className="caption-13 dim ellipsis menu-detail">{detail}</span>}
      <Icon name="chevronRight" size={14} stroke={2.6} className="dim" />
    </button>
  );
}

const guideSteps = [
  ["등록", "승인받은 발행인이 실물자산과 증권신고서, 투자설명서 같은 서류의 해시, 검증기관, 수익 배분 비율을 등록합니다."],
  ["심사", "전자등록기관이 서류를 심사해 승인하면 발행 한도가 정해지고 청약 기간이 열립니다."],
  ["청약·배정", "보유 승인을 받은 투자자만 청약하고, 청약금은 마감까지 보관됩니다. 마감 때 최소 모집에 못 미치면 전액 환불하고, 넘치면 비율대로 배정한 뒤 차액을 돌려줍니다. 수익권은 플랫폼을 거쳐야만 옮길 수 있습니다."],
  ["대조", "설비 계량기가 서명한 실적만 받고, 검증기관 3곳 중 2곳이 독립 자료로 계산한 값과 대조합니다."],
  ["정산", "통과한 기간의 수익만 들어와 정해진 비율로 나뉘고, 투자자는 원할 때 받아 갑니다."],
  ["매매", "보유자끼리 정해진 가격에 사고팔 수 있습니다. 대금과 수익권이 한 거래에서 함께 움직이고, 사는 쪽의 자격과 한도를 확인합니다."],
  ["만기", "만기가 되면 마지막 금액을 보유 좌수대로 나누고 수익권을 소각합니다."],
];

const notReal = [
  "설비와 선박은 가상입니다. 계량값과 항차 기록은 모의 자료이고, 설비 용량과 단가는 가정값입니다.",
  "예치금과 배당은 테스트 원화이며 실제 돈과 연결돼 있지 않습니다.",
  "서류는 모의 서류입니다. 배당수익률은 모의 실적을 1년으로 환산한 값이며 수익을 보장하지 않습니다.",
  "투자자, 발행인, 검증기관, 전자등록기관과 계량기는 체험용 키가 대신합니다. 그래서 누구나 어느 역할이든 실행해 볼 수 있습니다.",
  "상품 사진은 같은 종류 설비의 참고 사진입니다.",
];

export function Guide() {
  const route = useRoute();
  const trial = useRef<HTMLDivElement>(null);
  const focus = route.query.get("about") === "trial";
  useEffect(() => {
    if (focus) trial.current?.scrollIntoView({ block: "start" });
  }, [focus]);
  return (
    <Screen tabbar={false} header={<TopBar title="서비스 안내" backTo="/more" />}>
      <Card>
        <div className="guide-hero"><Mascot pose="guide" size={96} /><p className="guide-lead">부산의 실물자산에서 나오는 수익을, 검증된 실적만큼 나눠 받습니다.</p></div>
        {guideSteps.map(([title, text], i) => (
          <div key={title} className="guide-step">
            <span className="guide-num">{i + 1}</span>
            <div>
              <strong>{title}</strong>
              <p>{text}</p>
            </div>
          </div>
        ))}
      </Card>
      <div ref={trial} className="scroll-anchor">
        <Card>
          <h3 className="heading">체험판에서 실제가 아닌 것</h3>
          <ul className="plain-list">
            {notReal.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <p className="caption-13 dim prose-tight" style={{ marginTop: 10 }}>
            실제인 것: 솔라나에 배포된 프로그램과 그 위의 모든 기록, 태양광 검증에 쓰는 일사량 자료(Open-Meteo), 탄소 환산 계수.
          </p>
        </Card>
      </div>
      <Card>
        <h3 className="heading">체험판은 브라우저가 직접 서명해요</h3>
        <p className="prose" style={{ marginTop: 8 }}>
          실제 서비스에서는 증권 앱이 증권사 서버를 거치듯 계정 서버가 투자자를 대신해 서명합니다. 체험판은 설치 없이 둘러볼 수
          있도록 체험용 키로 브라우저에서 바로 서명합니다. 화면의 숫자는 모두 솔라나에 기록된 값을 읽어 온 것이고, 각 기록은
          탐색기에서 직접 확인할 수 있습니다.
        </p>
      </Card>
    </Screen>
  );
}

export function Connection() {
  const { state, updatedAt } = useStore();
  const programId = state?.programId ?? config.programId;
  let host = config.rpcUrl;
  try {
    host = new URL(config.rpcUrl).host;
  } catch {
    /* keep as is */
  }
  return (
    <Screen tabbar={false} header={<TopBar title="연결 정보" backTo="/more" />}>
      <Card>
        <InfoRow label="네트워크" value={state?.network ?? "연결 전"} />
        <InfoRow label="결제 수단" value="테스트 원화 토큰" />
        <InfoRow label="RPC" value={host} />
        <InfoRow label="마지막으로 읽은 시각" value={updatedAt ? timeOfDay(updatedAt) : "읽는 중"} />
      </Card>
      <Card>
        <h3 className="heading">프로그램</h3>
        <p className="mono" style={{ marginTop: 8 }}>{programId}</p>
        <a className="link-brand" href={explorerUrl("address", programId)} target="_blank" rel="noreferrer" style={{ marginTop: 10 }}>
          탐색기에서 보기 <Icon name="arrowUpRight" size={14} stroke={2.4} />
        </a>
        <p className="caption-13 dim prose-tight" style={{ marginTop: 12 }}>
          이 화면은 위 프로그램을 직접 읽고 씁니다. 15초마다, 그리고 프로그램에 새 기록이 생길 때마다 다시 읽어 와요.
        </p>
      </Card>
    </Screen>
  );
}

const credits = [
  {
    photo: "photos/solar.jpg",
    title: "부산신항 물류창고",
    author: "Romlogistics, CC BY-SA 3.0",
    url: "https://commons.wikimedia.org/wiki/File:Pantos_Logistics_-_Busan_New_Port_Warehouse.jpg",
  },
  {
    photo: "photos/solar-2.jpg",
    title: "지붕 태양광",
    author: "Asurnipal, CC BY-SA 4.0",
    url: "https://commons.wikimedia.org/wiki/File:Dornbirn-Rhombergs_Fabrik-photovoltaic_systems-01ASD.jpg",
  },
  {
    photo: "photos/ship.jpg",
    title: "로터 세일을 단 선박",
    author: "Wilsca, CC BY-SA 4.0",
    url: "https://commons.wikimedia.org/wiki/File:Norsepower_rotor_sails_modern_version_of_flettner_rotor.jpg",
  },
];

export function Credits() {
  return (
    <Screen tabbar={false} header={<TopBar title="사진·지도 출처" backTo="/more" />}>
      <p className="caption-13 dim prose-tight" style={{ padding: "0 4px" }}>
        상품 사진은 참고 사진이며, 위키미디어 공용에 공개된 사진을 크기만 줄여 사용했습니다. 사진 속 건물과 선박은 이 서비스의 상품과
        관계가 없습니다.
      </p>
      {credits.map((c) => (
        <Card key={c.photo} pad={12}>
          <div className="credit">
            <img src={c.photo} alt="" />
            <div>
              <strong>{c.title}</strong>
              <p className="caption-13 dim">{c.author}</p>
              <a className="link-brand small" href={c.url} target="_blank" rel="noreferrer">
                원본 보기
              </a>
            </div>
          </div>
        </Card>
      ))}
      <Card pad={16}>
        <strong>지도</strong>
        <p className="caption-13 dim" style={{ marginTop: 4 }}>
          부산 관제 화면의 행정구역 경계는 통계청 2013년 시군구 경계(southkorea-maps 정리본)를, 항로 지도의 육지는 Natural Earth 1:110m
          자료(퍼블릭 도메인)를 단순화해 썼습니다.
        </p>
        <a className="link-brand small" href="https://github.com/southkorea/southkorea-maps" target="_blank" rel="noreferrer">
          southkorea-maps
        </a>{" "}
        <a className="link-brand small" href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">
          Natural Earth
        </a>
      </Card>
    </Screen>
  );
}
