import { useState } from "react";
import { PublicKey, Transaction } from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID, createTransferCheckedInstruction } from "@solana/spl-token";
import { InvestorClass, InvestorStatus, ReportStatus, unitAccount } from "../../sdk";
import {
  accounts,
  clientFor,
  config,
  connection,
  giveTestWon,
  hexOf,
  nameOfWallet,
  sha256Hex,
  walletOf,
} from "./chain";
import {
  ActionButton,
  AddressLink,
  ReportChart,
  Sheet,
  StatusChip,
  Steps,
  TxLink,
  clock,
  yieldText,
} from "./components";
import { Activity, AssetView, Portfolio, ReportView, loadActivity, loadAsset, loadAssets, loadPortfolio } from "./data";
import { assetTypeName, count, metric, metricName, percentOfBps, period, splitRoleName, won } from "./format";
import { go, useApp, useLoad } from "./store";

// ---------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------

export function Home() {
  const { account, tick, run } = useApp();
  const { data, error } = useLoad(async () => {
    const assets = await loadAssets();
    const [portfolio, activity] = await Promise.all([loadPortfolio(account.id, assets), loadActivity(assets, 12)]);
    return { assets, portfolio, activity };
  }, [tick, account.id]);

  if (!data) return <p className="empty">{error ?? "불러오는 중"}</p>;
  const { assets, portfolio, activity } = data;
  const claimAll = () =>
    run(
      "배당 수령",
      async () => {
        let last = "";
        for (const h of portfolio.holdings) {
          if (h.claimable > 0) last = await clientFor(account.id).claim(h.asset.key);
        }
        return last;
      },
      `배당 ${won(portfolio.claimable)}을 받았습니다`,
    );

  return (
    <div className="screen">
      <section className="summary" onClick={() => go("/my")}>
        <div className="label">{account.label}의 투자</div>
        <div className="big">{won(portfolio.invested)}</div>
        <div className="summary-row">
          <div>
            <div className="label">받을 배당</div>
            <div className="mid">{won(portfolio.claimable)}</div>
          </div>
          <div onClick={(e) => e.stopPropagation()}>
            <ActionButton label="받기" disabled={portfolio.claimable <= 0} onRun={claimAll} />
          </div>
        </div>
      </section>

      <h2 className="section-title">투자할 수 있는 자산</h2>
      <div className="cards">
        {assets.map((asset) => {
          const held = portfolio.holdings.find((h) => h.asset.id === asset.id)?.units ?? 0;
          const sold = asset.totalUnits ? asset.unitsSold / asset.totalUnits : 0;
          const last = asset.reports[asset.reports.length - 1];
          return (
            <a key={asset.id} className="card" href={`#/asset/${asset.id}`}>
              <div className="card-top">
                <span className="tag">{assetTypeName(asset.assetType)}</span>
                <span className="muted">{asset.location}</span>
              </div>
              <div className="card-name">{asset.name}</div>
              <div className="card-figures">
                <div>
                  <div className="yield">{yieldText(asset)}</div>
                  <div className="label">최근 정산 실적을 1년으로 환산</div>
                </div>
                <div className="right">
                  <div className="mid">{won(asset.unitPrice)}</div>
                  <div className="label">1좌</div>
                </div>
              </div>
              <div className="progress" aria-label="모집률">
                <div style={{ width: `${Math.min(100, sold * 100)}%` }} />
              </div>
              <div className="card-foot">
                <span>
                  모집 {(sold * 100).toFixed(0)}%{held > 0 ? ` · 내 보유 ${count(held)}좌` : ""}
                </span>
                {last && (
                  <span>
                    {period(last.start, last.end)} <StatusChip status={last.status} />
                  </span>
                )}
              </div>
            </a>
          );
        })}
      </div>

      <h2 className="section-title">
        방금 일어난 일
        <a href="#/process">전체 과정</a>
      </h2>
      <ActivityList items={activity.slice(0, 5)} />
      <p className="fine">
        배당률은 지금까지 정산된 실적을 환산한 값이고 앞으로의 수익을 약속하지 않습니다. 데모 환경이며 돈은 테스트 원화입니다.
      </p>
    </div>
  );
}

export function ActivityList({ items }: { items: Activity[] }) {
  if (items.length === 0) return <p className="empty">아직 기록이 없습니다.</p>;
  return (
    <ul className="activity">
      {items.map((item) => (
        <li key={item.signature}>
          <div className="activity-main">
            <span className="actor">{item.actor}</span>
            <span>{item.text}</span>
          </div>
          <div className="activity-meta">
            {clock(item.time)} <TxLink signature={item.signature} />
          </div>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------
// Asset
// ---------------------------------------------------------------------

export function AssetScreen({ id }: { id: number }) {
  const { account, tick } = useApp();
  const [tab, setTab] = useState<"reports" | "payouts" | "info">("reports");
  const [sheet, setSheet] = useState<null | "buy" | "move" | ReportView>(null);
  const { data, error } = useLoad(async () => {
    const asset = await loadAsset(id);
    const portfolio = await loadPortfolio(account.id, [asset]);
    return { asset, portfolio };
  }, [id, tick, account.id]);

  if (!data) return <p className="empty">{error ?? "불러오는 중"}</p>;
  const { asset, portfolio } = data;
  const holding = portfolio.holdings[0];
  const held = holding?.units ?? 0;
  const sold = asset.totalUnits ? asset.unitsSold / asset.totalUnits : 0;
  const settled = asset.reports.filter((r) => r.status === ReportStatus.Settled);

  return (
    <div className="screen has-bar">
      <div className="hero">
        <div className="card-top">
          <span className="tag">{assetTypeName(asset.assetType)}</span>
          <span className="muted">{asset.location}</span>
        </div>
        <h1>{asset.name}</h1>
        <div className="yield large">{yieldText(asset)}</div>
        <div className="label">
          {asset.annualYield === null
            ? "정산된 기간이 3건 넘으면 표시됩니다"
            : `최근 ${Math.round(asset.yieldDays)}일 정산 실적을 1년으로 환산한 값`}
        </div>
        <div className="triple">
          <div>
            <div className="label">1좌</div>
            <div className="mid">{won(asset.unitPrice)}</div>
          </div>
          <div>
            <div className="label">모집</div>
            <div className="mid">{(sold * 100).toFixed(0)}%</div>
          </div>
          <div>
            <div className="label">내 보유</div>
            <div className="mid">{count(held)}좌</div>
          </div>
        </div>
      </div>

      <ReportChart asset={asset} />

      <div className="tabs">
        <button className={tab === "reports" ? "on" : ""} onClick={() => setTab("reports")}>
          실적 검증
        </button>
        <button className={tab === "payouts" ? "on" : ""} onClick={() => setTab("payouts")}>
          배당
        </button>
        <button className={tab === "info" ? "on" : ""} onClick={() => setTab("info")}>
          정보
        </button>
      </div>

      {tab === "reports" && (
        <ul className="rows">
          {[...asset.reports].reverse().map((r) => (
            <li key={r.index} onClick={() => setSheet(r)}>
              <div className="row-top">
                <span className="row-title">{period(r.start, r.end)}</span>
                <StatusChip status={r.status} />
              </div>
              <div className="row-sub">
                보고 {metric(r.metric, asset.metricUnit)}
                {r.reference > 0 && (
                  <>
                    {" "}
                    · 기준 {metric(r.reference, asset.metricUnit)} ·{" "}
                    <span className={r.deviationBps > asset.toleranceBps ? "over" : ""}>
                      {r.deviationBps > asset.toleranceBps && r.status !== ReportStatus.Flagged && r.status !== ReportStatus.Rejected
                        ? "정정 전 편차"
                        : "편차"}{" "}
                      {percentOfBps(r.deviationBps)}
                    </span>
                  </>
                )}
              </div>
              <Steps report={r} />
            </li>
          ))}
          {asset.reports.length === 0 && <p className="empty">아직 제출된 실적이 없습니다.</p>}
        </ul>
      )}

      {tab === "payouts" && (
        <>
          {holding && (
            <div className="mine">
              <div>
                <div className="label">받을 배당</div>
                <div className="mid">{won(holding.claimable)}</div>
              </div>
              <div>
                <div className="label">받은 배당</div>
                <div className="mid">{won(holding.claimed)}</div>
              </div>
            </div>
          )}
          <ul className="rows plain">
            {[...settled].reverse().map((r) => (
              <li key={r.index} onClick={() => setSheet(r)}>
                <div className="row-top">
                  <span className="row-title">{period(r.start, r.end)}</span>
                  <span className="strong">1좌당 {(r.investorAmount / Math.max(1, asset.unitsSold)).toFixed(1)}원</span>
                </div>
                <div className="row-sub">
                  수익 {won(r.revenue)} 중 투자자 몫 {won(r.investorAmount)}
                </div>
              </li>
            ))}
            {settled.length === 0 && <p className="empty">아직 정산된 기간이 없습니다.</p>}
          </ul>
        </>
      )}

      {tab === "info" && <AssetInfo asset={asset} />}

      <div className="bar">
        {held > 0 && (
          <button className="btn plain" onClick={() => setSheet("move")}>
            이전
          </button>
        )}
        <button className="btn primary wide" disabled={!asset.open} onClick={() => setSheet("buy")}>
          {asset.open ? "청약하기" : "모집 마감"}
        </button>
      </div>

      {sheet === "buy" && <BuySheet asset={asset} portfolio={portfolio} held={held} onClose={() => setSheet(null)} />}
      {sheet === "move" && <MoveSheet asset={asset} held={held} onClose={() => setSheet(null)} />}
      {sheet && typeof sheet === "object" && <ReportSheet asset={asset} report={sheet} onClose={() => setSheet(null)} />}
    </div>
  );
}

function AssetInfo({ asset }: { asset: AssetView }) {
  const raw = asset.raw;
  const parts = [
    { label: "투자자", bps: raw.investorShareBps as number, tone: "#1f6f97" },
    ...(raw.splits as any[]).map((s, i) => ({
      label: splitRoleName(s.role),
      bps: s.bps as number,
      tone: ["#7fa3bb", "#b9cbd7", "#dbe4ea"][i] ?? "#dbe4ea",
    })),
  ];
  return (
    <div className="info">
      <h3>수익을 나누는 방식</h3>
      <div className="splitbar">
        {parts.map((p) => (
          <div key={p.label} style={{ width: `${p.bps / 100}%`, background: p.tone }} />
        ))}
      </div>
      <ul className="legend">
        {parts.map((p) => (
          <li key={p.label}>
            <span className="dot" style={{ background: p.tone }} />
            {p.label} {percentOfBps(p.bps)}
          </li>
        ))}
      </ul>
      <p className="fine">
        검증을 통과한 기간의 수익만 들어오고, 위 비율대로 바로 나뉩니다. 투자자 몫은 보유 좌수에 비례해 쌓입니다.
      </p>

      <h3>실적을 믿는 근거</h3>
      <p className="body">
        {asset.assetType === 0
          ? "계량기 발전량을 그대로 믿지 않습니다. 검증기관이 그날 현장의 일사량으로 기대 발전량을 따로 계산해서 대조합니다."
          : asset.assetType === 1
            ? "선박이 보고한 절감량을 그대로 믿지 않습니다. 검증기관이 항차의 거리와 속력으로 기준 소모량을 다시 계산해서 대조합니다."
            : "제출된 실적을 검증기관이 독립 자료와 대조합니다."}{" "}
        편차가 {percentOfBps(asset.toleranceBps)}를 넘으면 정산이 자동으로 막힙니다.
      </p>

      <h3>기록된 정보</h3>
      <dl className="facts">
        <dt>발행</dt>
        <dd>
          {count(asset.unitsSold)} / {count(asset.totalUnits)}좌
        </dd>
        <dt>일반투자자 한도</dt>
        <dd>{Number(raw.retailCapUnits) > 0 ? `${count(raw.retailCapUnits)}좌` : "없음"}</dd>
        <dt>누적 정산 수익</dt>
        <dd>{won(raw.totalRevenueSettled)}</dd>
        <dt>검증된 {metricName(asset.metricUnit)}</dt>
        <dd>{metric(raw.totalMetricVerified, asset.metricUnit)}</dd>
        <dt>발행인</dt>
        <dd>
          {nameOfWallet(raw.issuer)} <AddressLink value={raw.issuer.toBase58()} />
        </dd>
        <dt>검증기관</dt>
        <dd>
          {nameOfWallet(raw.verifier)} <AddressLink value={raw.verifier.toBase58()} />
        </dd>
        <dt>자산 계정</dt>
        <dd>
          <AddressLink value={asset.key.toBase58()} />
        </dd>
        <dt>수익권 토큰</dt>
        <dd>
          <AddressLink value={raw.unitMint.toBase58()} /> 계좌 기본 동결
        </dd>
        <dt>서류 해시</dt>
        <dd className="mono small">{hexOf(raw.docHash).slice(0, 32)}…</dd>
      </dl>
    </div>
  );
}

function BuySheet(props: { asset: AssetView; portfolio: Portfolio; held: number; onClose: () => void }) {
  const { account, run } = useApp();
  const { asset, portfolio } = props;
  const [units, setUnits] = useState(100);
  const cost = units * asset.unitPrice;
  const record = portfolio.record;
  const approved = record?.status === InvestorStatus.Approved;
  const isRetail = record?.class === InvestorClass.Retail;
  const cap = Number(asset.raw.retailCapUnits);
  const left = asset.totalUnits - asset.unitsSold;
  return (
    <Sheet title="청약" onClose={props.onClose}>
      <div className="qty">
        <button onClick={() => setUnits((u) => Math.max(0, u - 10))} aria-label="10좌 빼기">
          −
        </button>
        <input type="number" inputMode="numeric" value={units} onChange={(e) => setUnits(Math.max(0, Number(e.target.value)))} />
        <span>좌</span>
        <button onClick={() => setUnits((u) => u + 10)} aria-label="10좌 더하기">
          +
        </button>
      </div>
      <div className="quick">
        {[10, 100, 500].map((n) => (
          <button key={n} onClick={() => setUnits((u) => u + n)}>
            +{n}
          </button>
        ))}
        <button onClick={() => setUnits(0)}>지우기</button>
      </div>
      <dl className="facts">
        <dt>결제 금액</dt>
        <dd className="strong">{won(cost)}</dd>
        <dt>테스트 원화 잔액</dt>
        <dd>{won(portfolio.balance)}</dd>
        <dt>남은 좌수</dt>
        <dd>{count(left)}좌</dd>
        {approved && isRetail && cap > 0 && (
          <>
            <dt>내 한도</dt>
            <dd>
              {count(props.held)} / {count(cap)}좌
            </dd>
          </>
        )}
      </dl>
      {!approved && <p className="warn-text">이 지갑은 보유 승인을 받지 않아서 청약이 거부됩니다. 눌러서 확인해 볼 수 있습니다.</p>}
      <ActionButton
        wide
        label={`${won(cost)} 청약`}
        disabled={units <= 0}
        onRun={async () => {
          const ok = await run("청약", () => clientFor(account.id).subscribe(asset.key, units), `${count(units)}좌를 청약했습니다`);
          if (ok) props.onClose();
        }}
      />
      {portfolio.balance < cost && (
        <ActionButton
          wide
          kind="plain"
          label="테스트 원화 1,000만 원 받기"
          onRun={() => run("테스트 원화 지급", () => giveTestWon(portfolio.wallet, 10_000_000))}
        />
      )}
    </Sheet>
  );
}

function MoveSheet(props: { asset: AssetView; held: number; onClose: () => void }) {
  const { account, run } = useApp();
  const { asset } = props;
  const others = accounts.filter((a) => a.id !== account.id);
  const [to, setTo] = useState(others[0].id);
  const [units, setUnits] = useState(10);
  const client = clientFor(account.id);

  const direct = async () => {
    // Skips the platform on purpose. The token program should refuse it.
    const from = walletOf(account.id);
    const tx = new Transaction().add(
      createTransferCheckedInstruction(
        unitAccount(asset.key, from),
        asset.raw.unitMint as PublicKey,
        unitAccount(asset.key, walletOf(to)),
        from,
        units,
        0,
        [],
        TOKEN_2022_PROGRAM_ID,
      ),
    );
    tx.feePayer = from;
    tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
    const signed = await client.provider.wallet.signTransaction(tx);
    const signature = await connection.sendRawTransaction(signed.serialize());
    await connection.confirmTransaction(signature, "confirmed");
    return signature;
  };

  return (
    <Sheet title="수익권 이전" onClose={props.onClose}>
      <label className="field">
        <span>받는 사람</span>
        <select value={to} onChange={(e) => setTo(e.target.value)}>
          {others.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label} ({a.hint})
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>좌수 (보유 {count(props.held)}좌)</span>
        <input type="number" inputMode="numeric" value={units} onChange={(e) => setUnits(Math.max(0, Number(e.target.value)))} />
      </label>
      <ActionButton
        wide
        label="이전"
        disabled={units <= 0 || units > props.held}
        onRun={async () => {
          const ok = await run("이전", () => client.transferUnits(asset.key, walletOf(to), units), `${count(units)}좌를 이전했습니다`);
          if (ok) props.onClose();
        }}
      />
      <ActionButton
        wide
        kind="plain"
        label="플랫폼을 거치지 않고 직접 보내 보기"
        disabled={units <= 0 || units > props.held}
        onRun={() => run("직접 전송", direct)}
      />
      <p className="fine">
        수익권 토큰 계좌는 평소에 동결돼 있습니다. 이전은 플랫폼이 양쪽의 보유 자격을 확인한 뒤에만 되고, 직접 전송은 거부됩니다.
      </p>
    </Sheet>
  );
}

function ReportSheet(props: { asset: AssetView; report: ReportView; onClose: () => void }) {
  const { asset, report: r } = props;
  const [check, setCheck] = useState("");
  const isFile = r.dataUri.startsWith("data/");
  const compare = async () => {
    setCheck("확인 중");
    try {
      const res = await fetch(r.dataUri);
      if (!res.ok) throw new Error();
      const actual = await sha256Hex(await res.arrayBuffer());
      setCheck(actual === hexOf(r.dataHash) ? "기록된 해시와 일치합니다" : "기록된 해시와 다릅니다");
    } catch {
      setCheck("원본을 불러오지 못했습니다");
    }
  };
  return (
    <Sheet title={`${period(r.start, r.end)} 실적`} onClose={props.onClose}>
      <div className="row-top">
        <StatusChip status={r.status} />
      </div>
      <Steps report={r} />
      <dl className="facts">
        <dt>보고값</dt>
        <dd>{metric(r.metric, asset.metricUnit)}</dd>
        <dt>기준값</dt>
        <dd>{r.reference > 0 ? metric(r.reference, asset.metricUnit) : "검증 전"}</dd>
        <dt>편차</dt>
        <dd className={r.deviationBps > asset.toleranceBps ? "over" : ""}>
          {r.reference > 0 ? `${percentOfBps(r.deviationBps)} (허용 ${percentOfBps(asset.toleranceBps)})` : ""}
        </dd>
        <dt>수익</dt>
        <dd>{won(r.revenue)}</dd>
        <dt>투자자 몫</dt>
        <dd>{r.status === ReportStatus.Settled ? won(r.investorAmount) : "정산 전"}</dd>
        <dt>제출</dt>
        <dd>{clock(r.submittedAt)}</dd>
        {r.verifiedAt > 0 && (
          <>
            <dt>대조</dt>
            <dd>{clock(r.verifiedAt)}</dd>
          </>
        )}
        {r.settledAt > 0 && (
          <>
            <dt>정산</dt>
            <dd>{clock(r.settledAt)}</dd>
          </>
        )}
      </dl>
      <h4>근거 자료</h4>
      <ul className="links">
        {isFile ? (
          <li>
            <a href={r.dataUri} target="_blank" rel="noreferrer">
              보고 원본 파일
            </a>
            <button className="link" onClick={compare}>
              {check || "해시 대조"}
            </button>
          </li>
        ) : (
          <li className="muted">데모에서 즉석으로 만든 모의 자료라 원본 파일은 없고 해시만 기록됐습니다.</li>
        )}
        {r.evidenceUri.startsWith("data/") && (
          <li>
            <a href={r.evidenceUri} target="_blank" rel="noreferrer">
              검증기관 계산 근거
            </a>
          </li>
        )}
        {r.evidenceUri.startsWith("http") && (
          <li>
            <a href={r.evidenceUri} target="_blank" rel="noreferrer">
              검증에 쓴 일사량 자료 (Open-Meteo)
            </a>
          </li>
        )}
        <li>
          <AddressLink value={r.key.toBase58()} label="솔라나에 기록된 내용 보기" />
        </li>
      </ul>
      {r.status === ReportStatus.Flagged && (
        <p className="warn-text">보고값이 기준값과 크게 달라 정산이 멈춰 있습니다. 검증기관이 고쳐 승인하거나 반려해야 풀립니다.</p>
      )}
    </Sheet>
  );
}

// ---------------------------------------------------------------------
// My assets
// ---------------------------------------------------------------------

export function My() {
  const { account, tick, run } = useApp();
  const { data, error } = useLoad(async () => {
    const assets = await loadAssets();
    const [portfolio, activity] = await Promise.all([loadPortfolio(account.id, assets), loadActivity(assets, 60)]);
    return { portfolio, activity };
  }, [tick, account.id]);
  if (!data) return <p className="empty">{error ?? "불러오는 중"}</p>;
  const { portfolio } = data;
  const mine = portfolio.wallet.toBase58();
  const history = data.activity.filter((a) => a.parties.includes(mine));

  return (
    <div className="screen">
      <section className="summary flat">
        <div className="label">투자 금액</div>
        <div className="big">{won(portfolio.invested)}</div>
        <div className="triple">
          <div>
            <div className="label">받을 배당</div>
            <div className="mid">{won(portfolio.claimable)}</div>
          </div>
          <div>
            <div className="label">받은 배당</div>
            <div className="mid">{won(portfolio.claimed)}</div>
          </div>
          <div>
            <div className="label">테스트 원화</div>
            <div className="mid">{won(portfolio.balance)}</div>
          </div>
        </div>
      </section>

      <h2 className="section-title">보유 자산</h2>
      {portfolio.holdings.length === 0 && <p className="empty">아직 보유한 수익권이 없습니다.</p>}
      <ul className="rows plain">
        {portfolio.holdings.map((h) => (
          <li key={h.asset.id}>
            <a className="row-link" href={`#/asset/${h.asset.id}`}>
              <div className="row-top">
                <span className="row-title">{h.asset.name}</span>
                <span className="strong">{won(h.units * h.asset.unitPrice)}</span>
              </div>
              <div className="row-sub">
                {count(h.units)}좌 · {yieldText(h.asset)} · 받은 배당 {won(h.claimed)}
              </div>
            </a>
            <div className="row-action">
              <span>받을 배당 {won(h.claimable)}</span>
              <ActionButton
                kind="plain"
                label="받기"
                disabled={h.claimable <= 0}
                onRun={() => run("배당 수령", () => clientFor(account.id).claim(h.asset.key), `배당 ${won(h.claimable)}을 받았습니다`)}
              />
            </div>
          </li>
        ))}
      </ul>

      <h2 className="section-title">거래 내역</h2>
      {history.length === 0 && <p className="empty">아직 거래 내역이 없습니다.</p>}
      <ul className="history">
        {history.map((item) => (
          <li key={item.signature}>
            <div>
              <div>{item.text}</div>
              <div className="activity-meta">
                {clock(item.time)} <TxLink signature={item.signature} />
              </div>
            </div>
            {item.amount !== undefined && (
              <div className={item.amount >= 0 ? "plus" : "minus"}>
                {item.amount >= 0 ? "+" : "−"}
                {won(Math.abs(item.amount))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------
// More
// ---------------------------------------------------------------------

export function More() {
  const { account, setAccount, tick, run } = useApp();
  const { data } = useLoad(
    () => Promise.all(accounts.map(async (a) => ({ account: a, portfolio: await loadPortfolio(a.id) }))),
    [tick],
  );
  const statusOf = (record: any) =>
    !record
      ? "승인 기록 없음"
      : record.status === InvestorStatus.Approved
        ? record.class === InvestorClass.Professional
          ? "전문투자자"
          : "일반투자자"
        : "자격 해제";

  return (
    <div className="screen">
      <h2 className="section-title">계정</h2>
      <ul className="rows plain">
        {(data ?? accounts.map((a) => ({ account: a, portfolio: null as Portfolio | null }))).map(({ account: a, portfolio }) => (
          <li key={a.id} className={a.id === account.id ? "selected" : ""} onClick={() => setAccount(a.id)}>
            <div className="row-top">
              <span className="row-title">{a.label}</span>
              <span className="chip">{a.id === account.id ? "사용 중" : "바꾸기"}</span>
            </div>
            <div className="row-sub">
              {portfolio ? `${statusOf(portfolio.record)} · 투자 ${won(portfolio.invested)} · 테스트 원화 ${won(portfolio.balance)}` : a.hint}
            </div>
          </li>
        ))}
      </ul>
      <ActionButton
        wide
        kind="plain"
        label="테스트 원화 1,000만 원 받기"
        onRun={() => run("테스트 원화 지급", () => giveTestWon(walletOf(account.id), 10_000_000), "테스트 원화 1,000만 원이 들어왔습니다")}
      />

      <h2 className="section-title">이 서비스가 하는 일</h2>
      <ol className="explain">
        <li>
          <strong>등록</strong> 승인받은 발행인이 실물자산과 서류 해시, 검증기관, 수익 배분 비율을 등록합니다.
        </li>
        <li>
          <strong>발행</strong> 보유 승인을 받은 투자자만 수익권을 삽니다. 수익권은 플랫폼을 거쳐야만 옮길 수 있습니다.
        </li>
        <li>
          <strong>대조</strong> 설비 실적이 기간마다 제출되고, 검증기관이 독립 자료로 계산한 값과 대조합니다.
        </li>
        <li>
          <strong>정산</strong> 통과한 기간의 수익만 들어와 정해진 비율로 나뉘고, 투자자는 원할 때 받아 갑니다.
        </li>
      </ol>

      <h2 className="section-title">환경</h2>
      <dl className="facts">
        <dt>네트워크</dt>
        <dd>{config.cluster === "devnet" ? "솔라나 devnet" : "로컬 테스트 네트워크"}</dd>
        <dt>프로그램</dt>
        <dd>
          <AddressLink value={config.programId} />
        </dd>
        <dt>결제 수단</dt>
        <dd>
          테스트 원화 토큰 <AddressLink value={config.payoutMint} />
        </dd>
      </dl>
      <p className="fine">
        데모용 계정의 키가 앱에 들어 있어서 누구나 역할을 바꿔 가며 써 볼 수 있습니다. 실제 돈이나 실제 설비와 연결돼 있지 않습니다.
      </p>
    </div>
  );
}
