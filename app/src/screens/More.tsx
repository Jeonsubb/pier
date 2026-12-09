import { config, explorerUrl } from "../chain";
import { timeOfDay } from "../format";
import { Icon, IconName } from "../icons";
import { shortWallet } from "../model";
import { go, useStore } from "../store";
import { Card, Chip, InfoRow, Screen, SectionHeader, TopBar } from "../ui";

export function More() {
  const { state, accountId, switchAccount } = useStore();
  const account = state?.account;
  return (
    <Screen header={<TopBar title="전체" />}>
      {account && (
        <Card>
          <div className="profile">
            <span className="avatar">{account.label.slice(0, 1)}</span>
            <div className="grow min0">
              <p className="baseline-row" style={{ alignItems: "center" }}>
                <strong className="profile-name">{account.label}</strong>
                <Chip text={account.status} tone={state?.portfolio.approved ? "brand" : "warn"} />
              </p>
              <p className="caption-13 dim" style={{ marginTop: 4 }}>계좌 {shortWallet(account.wallet)}</p>
            </div>
          </div>
        </Card>
      )}
      <SectionHeader title="계좌 바꾸기" />
      <Card pad={8}>
        {(state?.accounts ?? []).map((a) => (
          <button key={a.id} className="list-button" data-testid={`account-${a.id}`} onClick={() => switchAccount(a.id)}>
            <span className="grow align-start">
              <strong>{a.label}</strong>
              <small style={{ color: a.approved ? "var(--dim)" : "var(--warn)" }}>
                {a.status} · {shortWallet(a.wallet)}
              </small>
            </span>
            {a.id === accountId && <Icon name="check" size={18} stroke={2.6} className="brand" />}
          </button>
        ))}
      </Card>
      <SectionHeader title="서비스" />
      <Card pad={8}>
        <MenuRow icon="book" title="Pier가 하는 일" onClick={() => go("/more/guide")} />
        <MenuRow icon="sliders" title="데모 콘솔" detail="다른 참여자 역할 실행" onClick={() => go("/more/console")} testId="open-console" />
        <MenuRow icon="globe" title="부산 관제 화면" detail="큰 화면용 지도와 체인 기록" onClick={() => go("/live")} />
        <MenuRow icon="globe" title="연결 설정" detail={state?.network ?? "연결 전"} onClick={() => go("/more/connection")} />
        <MenuRow icon="photo" title="사진·지도 출처" onClick={() => go("/more/credits")} />
      </Card>
      <p className="fineprint">
        데모 서비스입니다. 예치금은 테스트 원화이고, 상품의 설비와 선박은 가상이며 실제 돈과 연결돼 있지 않습니다.
      </p>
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

export function Guide() {
  return (
    <Screen tabbar={false} header={<TopBar title="Pier가 하는 일" backTo="/more" />}>
      <Card>
        <p className="guide-lead">부산의 실물자산에서 나오는 수익을, 검증된 실적만큼 나눠 받습니다.</p>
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
      <Card>
        <h3 className="heading">이 데모는 브라우저가 직접 서명해요</h3>
        <p className="prose" style={{ marginTop: 8 }}>
          실제 서비스에서는 증권 앱이 증권사 서버를 거치듯 계정 서버가 투자자를 대신해 서명합니다. 이 웹 데모는 설치 없이 둘러볼 수
          있도록 데모용 키로 브라우저에서 바로 서명합니다. 화면의 숫자는 모두 솔라나에 기록된 값을 읽어 온 것이고, 각 기록은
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
    <Screen tabbar={false} header={<TopBar title="연결 설정" backTo="/more" />}>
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
