import { useState } from "react";
import { PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID, createTransferCheckedInstruction } from "@solana/spl-token";
import { InvestorClass, InvestorStatus, ReportStatus, pda, unitAccount } from "../../../sdk";
import { SolarSite, dayBounds, expectedWh, fetchIrradiance, irradianceUrl } from "../../../adapters/solar";
import { ShipProfile, VoyageLeg, expectedSavingKg, legBounds } from "../../../adapters/ship";
import {
  bytesOfHex,
  clientFor,
  connection,
  explorerUrl,
  giveTestWon,
  hexOf,
  investorRoles,
  nameOfWallet,
  reader,
  sha256Hex,
  walletOf,
  wonBalance,
} from "../chain";
import {
  assetTypeName,
  count,
  dateTime,
  metric,
  metricName,
  num,
  percentOfBps,
  period,
  splitRoleName,
  won,
} from "../format";
import { ActionButton, Address, Section, Stat, StatusBadge, useApp, useLoad } from "../ui";

type Loaded = {
  assetKey: PublicKey;
  asset: any;
  reports: { publicKey: PublicKey; account: any }[];
  doc: any | null;
  dataset: any | null;
  holders: { name: string; wallet: PublicKey; units: number; claimed: number }[];
  me: null | {
    wallet: PublicKey;
    record: any | null;
    position: any | null;
    claimable: number;
    balance: number;
  };
};

const kindOf = (assetType: number) => (assetType === 0 ? "solar" : assetType === 1 ? "ship" : null);

async function loadAsset(id: number, roleKey?: string): Promise<Loaded> {
  const assetKey = pda.asset(id);
  const asset = await reader.fetchAsset(assetKey);
  const reports = await reader.fetchReports(assetKey);
  const getJson = (uri: string) =>
    fetch(uri)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
  const doc = asset.docUri ? await getJson(asset.docUri) : null;
  const kind = kindOf(asset.assetType);
  let dataset = kind ? await getJson(`data/${kind}/index.json`) : null;
  if (dataset && dataset.asset !== assetKey.toBase58()) dataset = null;

  const holders = (
    await Promise.all(
      investorRoles.map(async (r) => {
        const wallet = walletOf(r.key!);
        const position = await reader.fetchPosition(assetKey, wallet);
        return { name: nameOfWallet(wallet), wallet, units: num(position?.units), claimed: num(position?.claimed) };
      }),
    )
  ).filter((h) => h.units > 0 || h.claimed > 0);

  let me: Loaded["me"] = null;
  if (roleKey) {
    const wallet = walletOf(roleKey);
    const [record, position, claimable, balance] = await Promise.all([
      reader.fetchInvestor(wallet),
      reader.fetchPosition(assetKey, wallet),
      reader.claimable(assetKey, wallet),
      wonBalance(wallet),
    ]);
    me = { wallet, record, position, claimable: Number(claimable), balance };
  }
  return { assetKey, asset, reports, doc, dataset, holders, me };
}

export function AssetDetail({ id }: { id: number }) {
  const { role, tick } = useApp();
  const { data, error, loading } = useLoad(() => loadAsset(id, role.key), [id, tick, role.id]);

  if (error) return <p className="empty">자산을 불러오지 못했습니다. {error}</p>;
  if (!data) return <p className="empty">{loading ? "불러오는 중" : ""}</p>;
  const { asset, assetKey, reports } = data;
  const unit = asset.metricUnit as number;
  const settled = reports.filter((r) => r.account.status === ReportStatus.Settled);
  const open = reports.filter(
    (r) => r.account.status !== ReportStatus.Settled && r.account.status !== ReportStatus.Rejected,
  );
  const sold = num(asset.unitsSold);
  const perUnitPaid = sold > 0 ? num(asset.totalToInvestors) / sold : 0;

  return (
    <div className="page">
      <a className="back" href="#/">
        자산 목록
      </a>
      <header className="asset-head">
        <div>
          <div className="eyebrow">
            {assetTypeName(asset.assetType)} · 자산 #{num(asset.id)} · {asset.offeringOpen ? "모집 중" : "모집 마감"}
          </div>
          <h1>{asset.name}</h1>
          <div className="sub">{asset.location}</div>
        </div>
      </header>

      <div className="stats">
        <Stat
          label="판매 좌수"
          value={`${count(asset.unitsSold)} / ${count(asset.totalUnits)}`}
          note={`1좌 ${won(asset.unitPrice)}`}
        />
        <Stat label={`검증된 누적 ${metricName(unit)}`} value={metric(asset.totalMetricVerified, unit)} note={`정산 ${settled.length}건`} />
        <Stat label="누적 정산 수익" value={won(asset.totalRevenueSettled)} />
        <Stat
          label="투자자에게 배분된 금액"
          value={won(asset.totalToInvestors)}
          note={sold > 0 ? `1좌당 ${perUnitPaid.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}원` : undefined}
        />
      </div>

      <div className="columns">
        <div className="main">
          <Section
            title="실적 보고와 검증"
            aside={open.length > 0 ? `처리 중 ${open.length}건` : "모두 처리됨"}
          >
            <ReportChart reports={reports} unit={unit} />
            <ReportTable data={data} />
          </Section>

          <Section title="수익을 나누는 방식">
            <SplitBar asset={asset} />
          </Section>

          <Section title="검증 방식">
            <dl className="facts">
              <dt>보고값</dt>
              <dd>{data.doc?.verification?.reported ?? "데이터 수집기가 제출한 값"}</dd>
              <dt>기준값</dt>
              <dd>{data.doc?.verification?.reference ?? "검증기관이 독립 자료로 계산한 값"}</dd>
              {data.doc?.verification?.formula && (
                <>
                  <dt>계산식</dt>
                  <dd>{data.doc.verification.formula}</dd>
                </>
              )}
              <dt>허용 편차</dt>
              <dd>
                {percentOfBps(asset.toleranceBps)} 이내면 검증 완료, 넘으면 확인 필요로 표시되고 정산이 막힙니다.
              </dd>
              {data.doc?.note && (
                <>
                  <dt>유의</dt>
                  <dd>{data.doc.note}</dd>
                </>
              )}
            </dl>
          </Section>

          <Section title="보유 현황">
            {data.holders.length === 0 ? (
              <p className="empty">아직 보유자가 없습니다.</p>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>보유자</th>
                    <th className="r">좌수</th>
                    <th className="r">비중</th>
                    <th className="r">받아 간 배당</th>
                  </tr>
                </thead>
                <tbody>
                  {data.holders.map((h) => (
                    <tr key={h.name}>
                      <td>{h.name}</td>
                      <td className="r">{count(h.units)}</td>
                      <td className="r">{sold > 0 ? `${((h.units / sold) * 100).toFixed(1)}%` : ""}</td>
                      <td className="r">{won(h.claimed)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Section>

          <Section title="온체인 기록">
            <dl className="facts">
              <dt>자산 계정</dt>
              <dd>
                <Address value={assetKey.toBase58()} />
              </dd>
              <dt>수익권 토큰</dt>
              <dd>
                <Address value={asset.unitMint.toBase58()} /> Token-2022, 계좌 기본 동결, 강제 이전 권한 설정
              </dd>
              <dt>배당 보관 계좌</dt>
              <dd>
                <Address value={asset.payoutVault.toBase58()} />
              </dd>
              <dt>발행인</dt>
              <dd>
                {nameOfWallet(asset.issuer)} <Address value={asset.issuer.toBase58()} />
              </dd>
              <dt>검증기관</dt>
              <dd>
                {nameOfWallet(asset.verifier)} <Address value={asset.verifier.toBase58()} />
              </dd>
              <dt>등록 서류 해시</dt>
              <dd className="mono small">{hexOf(asset.docHash)}</dd>
            </dl>
          </Section>
        </div>

        <aside className="side">
          <RolePanel data={data} />
        </aside>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------

function ReportChart({ reports, unit }: { reports: Loaded["reports"]; unit: number }) {
  if (reports.length === 0) return null;
  const values = reports.map((r) => ({
    metric: num(r.account.metric),
    reference: num(r.account.reference),
    status: r.account.status as number,
    label: period(r.account.periodStart, r.account.periodEnd),
  }));
  const max = Math.max(...values.map((v) => Math.max(v.metric, v.reference)), 1);
  const width = 720;
  const height = 150;
  const gap = 6;
  const bar = (width - gap * (values.length - 1)) / values.length;
  const tone = ["#9aa6b2", "#2f6f8f", "#c8791a", "#b23b3b", "#2f6f8f"];
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${width} ${height + 18}`} role="img" aria-label="기간별 보고값과 기준값">
        {values.map((v, i) => {
          const x = i * (bar + gap);
          const h = (v.metric / max) * height;
          const refY = height - (v.reference / max) * height;
          return (
            <g key={i}>
              <rect x={x} y={height - h} width={bar} height={h} fill={tone[v.status]} opacity={v.status === 4 ? 1 : 0.75}>
                <title>{`${v.label} 보고 ${metric(v.metric, unit)}${v.reference ? ` / 기준 ${metric(v.reference, unit)}` : ""}`}</title>
              </rect>
              {v.reference > 0 && <line x1={x - 1} x2={x + bar + 1} y1={refY} y2={refY} stroke="#11202c" strokeWidth={2} />}
            </g>
          );
        })}
        <line x1={0} x2={width} y1={height} y2={height} stroke="#c9d1d8" />
        <text x={0} y={height + 14} className="axis">
          {values[0].label}
        </text>
        <text x={width} y={height + 14} textAnchor="end" className="axis">
          {values[values.length - 1].label}
        </text>
      </svg>
      <figcaption>
        막대는 보고값, 가로선은 검증기관이 계산한 기준값입니다. 주황색은 편차가 허용 범위를 넘어 정산이 막힌 기간입니다.
      </figcaption>
    </figure>
  );
}

function ReportTable({ data }: { data: Loaded }) {
  const { asset, reports } = data;
  const unit = asset.metricUnit as number;
  const [checks, setChecks] = useState<Record<string, string>>({});
  if (reports.length === 0) return <p className="empty">아직 제출된 실적이 없습니다.</p>;

  const checkFile = async (key: string, uri: string, expected: number[]) => {
    setChecks((c) => ({ ...c, [key]: "확인 중" }));
    try {
      const res = await fetch(uri);
      if (!res.ok) throw new Error("파일 없음");
      const actual = await sha256Hex(await res.arrayBuffer());
      setChecks((c) => ({ ...c, [key]: actual === hexOf(expected) ? "원본 일치" : "불일치" }));
    } catch {
      setChecks((c) => ({ ...c, [key]: "확인 불가" }));
    }
  };

  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>기간</th>
            <th className="r">보고값</th>
            <th className="r">기준값</th>
            <th className="r">편차</th>
            <th>상태</th>
            <th className="r">수익</th>
            <th className="r">투자자 몫</th>
            <th>자료</th>
          </tr>
        </thead>
        <tbody>
          {[...reports].reverse().map((r) => {
            const a = r.account;
            const key = r.publicKey.toBase58();
            const isFile = (uri: string) => uri.startsWith("data/");
            return (
              <tr key={key}>
                <td className="nowrap">{period(a.periodStart, a.periodEnd)}</td>
                <td className="r">{metric(a.metric, unit)}</td>
                <td className="r">{num(a.reference) ? metric(a.reference, unit) : ""}</td>
                <td className={`r ${a.deviationBps > asset.toleranceBps ? "over" : ""}`}>
                  {num(a.reference) ? percentOfBps(a.deviationBps) : ""}
                </td>
                <td>
                  <StatusBadge status={a.status} />
                </td>
                <td className="r">{won(a.revenue)}</td>
                <td className="r">{a.status === ReportStatus.Settled ? won(a.investorAmount) : ""}</td>
                <td className="evidence">
                  {a.dataUri && isFile(a.dataUri) && (
                    <>
                      <a href={a.dataUri} target="_blank" rel="noreferrer">
                        원본
                      </a>
                      <button className="link" onClick={() => checkFile(`${key}-d`, a.dataUri, a.dataHash)}>
                        {checks[`${key}-d`] ?? "대조"}
                      </button>
                    </>
                  )}
                  {a.evidenceUri && isFile(a.evidenceUri) && (
                    <a href={a.evidenceUri} target="_blank" rel="noreferrer">
                      근거
                    </a>
                  )}
                  {a.evidenceUri && a.evidenceUri.startsWith("http") && (
                    <a href={a.evidenceUri} target="_blank" rel="noreferrer">
                      출처
                    </a>
                  )}
                  <a href={explorerUrl("address", key)} target="_blank" rel="noreferrer">
                    기록
                  </a>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function SplitBar({ asset }: { asset: any }) {
  const parts = [
    { label: "투자자", bps: asset.investorShareBps as number, tone: "#2f6f8f" },
    ...(asset.splits as any[]).map((s, i) => ({
      label: `${splitRoleName(s.role)} (${nameOfWallet(s.recipient)})`,
      bps: s.bps as number,
      tone: ["#7d93a5", "#b5c1cb", "#d8dee4"][i] ?? "#d8dee4",
    })),
  ];
  return (
    <div>
      <div className="splitbar">
        {parts.map((p) => (
          <div key={p.label} style={{ width: `${p.bps / 100}%`, background: p.tone }} title={`${p.label} ${percentOfBps(p.bps)}`} />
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
      <p className="note">
        검증을 통과한 기간의 수익이 들어오면 정해진 비율대로 바로 나뉩니다. 투자자 몫은 보유 좌수에 비례해 쌓이고, 각자 원할 때 받아 갑니다.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------
// What the current role can do
// ---------------------------------------------------------------------

function RolePanel({ data }: { data: Loaded }) {
  const { role } = useApp();
  if (role.kind === "visitor") {
    return (
      <div className="panel">
        <h3>방문자 화면</h3>
        <p className="note">
          이 화면의 숫자는 모두 솔라나에 기록된 값을 그대로 읽어 온 것입니다. 위에서 역할을 바꾸면 청약, 실적 제출, 검증, 정산을 직접 해 볼 수 있습니다.
        </p>
      </div>
    );
  }
  if (role.kind === "investor") return <InvestorPanel data={data} />;
  if (role.kind === "issuer") return <IssuerPanel data={data} />;
  if (role.kind === "reporter") return <ReporterPanel data={data} />;
  if (role.kind === "verifier") return <VerifierPanel data={data} />;
  return <OperatorPanel data={data} />;
}

function InvestorPanel({ data }: { data: Loaded }) {
  const { role, run } = useApp();
  const { asset, assetKey, me } = data;
  const [units, setUnits] = useState(100);
  const others = investorRoles.filter((r) => r.id !== role.id);
  const [toRole, setToRole] = useState(others[0].key!);
  const [moveUnits, setMoveUnits] = useState(10);
  if (!me) return null;
  const client = clientFor(role.key!);
  const approved = me.record?.status === InvestorStatus.Approved;
  const held = num(me.position?.units);
  const cost = units * num(asset.unitPrice);
  const cap = num(asset.retailCapUnits);
  const isRetail = me.record?.class === InvestorClass.Retail;

  const tryDirectTransfer = async () => {
    // Bypasses the platform on purpose. The token program should refuse it.
    const keypair = (client.provider.wallet as any).publicKey as PublicKey;
    const to = walletOf(toRole);
    const tx = new Transaction().add(
      createTransferCheckedInstruction(
        unitAccount(assetKey, keypair),
        asset.unitMint,
        unitAccount(assetKey, to),
        keypair,
        moveUnits,
        0,
        [],
        TOKEN_2022_PROGRAM_ID,
      ),
    );
    tx.feePayer = keypair;
    tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
    const signed = await client.provider.wallet.signTransaction(tx);
    const signature = await connection.sendRawTransaction(signed.serialize());
    await connection.confirmTransaction(signature, "confirmed");
    return signature;
  };

  return (
    <div className="panel">
      <h3>{role.label}</h3>
      <dl className="facts tight">
        <dt>보유 자격</dt>
        <dd>
          {approved ? (isRetail ? "승인됨 (일반투자자)" : "승인됨 (전문투자자)") : me.record?.status === InvestorStatus.Revoked ? "해제됨" : "승인 기록 없음"}
        </dd>
        <dt>보유 좌수</dt>
        <dd>
          {count(held)}좌{isRetail && cap > 0 ? ` (한도 ${count(cap)}좌)` : ""}
        </dd>
        <dt>받을 배당</dt>
        <dd className="strong">{won(me.claimable)}</dd>
        <dt>받아 간 배당</dt>
        <dd>{won(me.position?.claimed)}</dd>
        <dt>테스트 원화</dt>
        <dd>{won(me.balance)}</dd>
      </dl>

      <div className="actions">
        <ActionButton
          label="배당 받기"
          disabled={me.claimable <= 0}
          onRun={() => run("배당 수령", () => client.claim(assetKey))}
        />
        <ActionButton
          kind="plain"
          label="테스트 원화 1,000만 원 받기"
          onRun={() => run("테스트 원화 지급", () => giveTestWon(me.wallet, 10_000_000))}
        />
      </div>

      <h4>청약</h4>
      <div className="form-row">
        <input type="number" min={1} value={units} onChange={(e) => setUnits(Math.max(0, Number(e.target.value)))} />
        <span className="unit">좌</span>
        <ActionButton
          label={`${won(cost)} 청약`}
          disabled={units <= 0 || !asset.offeringOpen}
          onRun={() => run("청약", () => client.subscribe(assetKey, units))}
        />
      </div>
      {!approved && <p className="note warn">승인되지 않은 지갑이라 청약이 거부됩니다. 눌러서 확인해 볼 수 있습니다.</p>}

      <h4>다른 보유자에게 이전</h4>
      <div className="form-row">
        <select value={toRole} onChange={(e) => setToRole(e.target.value)}>
          {others.map((r) => (
            <option key={r.id} value={r.key}>
              {r.label}
            </option>
          ))}
        </select>
        <input type="number" min={1} value={moveUnits} onChange={(e) => setMoveUnits(Math.max(0, Number(e.target.value)))} />
        <span className="unit">좌</span>
      </div>
      <div className="actions">
        <ActionButton
          label="플랫폼으로 이전"
          disabled={moveUnits <= 0 || held < moveUnits}
          onRun={() => run("이전", () => client.transferUnits(assetKey, walletOf(toRole), moveUnits))}
        />
        <ActionButton
          kind="plain"
          label="플랫폼 밖에서 직접 보내 보기"
          disabled={moveUnits <= 0 || held < moveUnits}
          onRun={() => run("직접 전송", tryDirectTransfer)}
        />
      </div>
      <p className="note">
        수익권 토큰 계좌는 평소에 동결돼 있어서 직접 전송은 거부됩니다. 이전은 플랫폼이 양쪽 자격을 확인한 뒤에만 됩니다.
      </p>
    </div>
  );
}

function IssuerPanel({ data }: { data: Loaded }) {
  const { role, run } = useApp();
  const { asset, assetKey, reports } = data;
  const client = clientFor(role.key!);
  const mine = asset.issuer.toBase58() === walletOf(role.key!).toBase58();
  const ready = reports.filter((r) => r.account.status === ReportStatus.Verified);
  const available = num(asset.raised) - num(asset.raiseWithdrawn);
  if (!mine) {
    return (
      <div className="panel">
        <h3>{role.label}</h3>
        <p className="note">이 자산의 발행인이 아닙니다.</p>
      </div>
    );
  }
  return (
    <div className="panel">
      <h3>{role.label}</h3>
      <h4>정산 대기</h4>
      {ready.length === 0 && <p className="note">검증을 통과하고 정산을 기다리는 기간이 없습니다.</p>}
      {ready.map((r) => (
        <div className="task" key={r.publicKey.toBase58()}>
          <div>
            <div>{period(r.account.periodStart, r.account.periodEnd)}</div>
            <div className="note">수익 {won(r.account.revenue)}</div>
          </div>
          <ActionButton
            label="대금 입금 후 정산"
            onRun={() =>
              run("정산", async () => {
                // Demo only: the sale proceeds arrive as test won before settling.
                await giveTestWon(walletOf(role.key!), num(r.account.revenue));
                return client.settleReport(assetKey, num(r.account.index));
              })
            }
          />
        </div>
      ))}
      <p className="note">
        데모에서는 전력 판매 대금이나 절감액이 들어온 것으로 보고 테스트 원화를 먼저 채운 뒤 정산합니다. 검증을 통과하지 못한 기간은 정산할 수 없습니다.
      </p>

      <h4>모집</h4>
      <dl className="facts tight">
        <dt>모집 금액</dt>
        <dd>{won(asset.raised)}</dd>
        <dt>인출 가능</dt>
        <dd>{won(available)}</dd>
      </dl>
      <div className="actions">
        <ActionButton
          kind="plain"
          label="모집금 인출"
          disabled={available <= 0}
          onRun={() => run("모집금 인출", () => client.withdrawRaise(assetKey, available))}
        />
        <ActionButton
          kind="plain"
          label="모집 마감"
          disabled={!asset.offeringOpen}
          onRun={() => run("모집 마감", () => client.closeOffering(assetKey))}
        />
      </div>
    </div>
  );
}

function ReporterPanel({ data }: { data: Loaded }) {
  const { role, run } = useApp();
  const { asset, assetKey, reports, dataset } = data;
  const client = clientFor(role.key!);
  const unit = asset.metricUnit as number;
  const submittedStarts = new Set(reports.map((r) => num(r.account.periodStart)));

  type Pending = { label: string; start: number; end: number; metric: number; revenue: number; dataHash: number[]; dataUri: string };
  let pending: Pending[] = [];
  if (dataset?.days) {
    pending = (dataset.days as any[])
      .filter((d) => d.meteredWh > 0)
      .map((d) => ({ ...dayBounds(d.day), label: d.day, metric: d.meteredWh, revenue: d.revenue, dataHash: d.dataHash, dataUri: d.dataUri }))
      .filter((d) => !submittedStarts.has(d.start));
  } else if (dataset?.legs) {
    pending = (dataset.legs as any[])
      .map((l) => ({
        ...legBounds(l.leg as VoyageLeg),
        label: `${l.leg.from} → ${l.leg.to}`,
        metric: l.savingKg,
        revenue: l.revenue,
        dataHash: l.dataHash,
        dataUri: l.dataUri,
      }))
      .filter((d) => !submittedStarts.has(d.start));
  }

  return (
    <div className="panel">
      <h3>{role.label}</h3>
      <h4>제출할 실적</h4>
      {pending.length === 0 && <p className="note">제출을 기다리는 계량 자료가 없습니다.</p>}
      {pending.map((p) => (
        <div className="task" key={p.start}>
          <div>
            <div>{p.label}</div>
            <div className="note">
              {metric(p.metric, unit)} · 수익 {won(p.revenue)}
            </div>
          </div>
          <ActionButton
            label="제출"
            onRun={() =>
              run("실적 제출", async () => {
                const result = await client.submitReport(assetKey, {
                  periodStart: p.start,
                  periodEnd: p.end,
                  metric: p.metric,
                  revenue: p.revenue,
                  dataHash: p.dataHash,
                  dataUri: p.dataUri,
                });
                return result.signature;
              })
            }
          />
        </div>
      ))}
      <p className="note">
        원본 자료의 해시가 함께 기록되므로 나중에 자료가 바뀌면 드러납니다. 데모의 계량값은 모의값입니다.
      </p>
    </div>
  );
}

type Preview = { reference: number; evidence: unknown; evidenceUri: string; hours?: { time: string; wattsPerM2: number }[] };

function VerifierPanel({ data }: { data: Loaded }) {
  const { role, run } = useApp();
  const { asset, assetKey, reports, dataset } = data;
  const client = clientFor(role.key!);
  const unit = asset.metricUnit as number;
  const [previews, setPreviews] = useState<Record<string, Preview | "loading" | string>>({});
  const isVerifier = asset.verifier.toBase58() === walletOf(role.key!).toBase58();
  const waiting = reports.filter((r) => r.account.status === ReportStatus.Submitted);
  const flagged = reports.filter((r) => r.account.status === ReportStatus.Flagged);

  const compute = async (key: string, report: any) => {
    setPreviews((p) => ({ ...p, [key]: "loading" }));
    try {
      let preview: Preview;
      if (asset.assetType === 0 && dataset?.site) {
        const site = dataset.site as SolarSite;
        const day = new Date((num(report.periodStart) + 9 * 3600) * 1000).toISOString().slice(0, 10);
        const hours = await fetchIrradiance(site, day);
        const reference = expectedWh(site, hours);
        const url = irradianceUrl(site, day);
        preview = {
          reference,
          hours,
          evidence: { source: url, site, hourly: hours, expectedWh: reference },
          evidenceUri: url.length <= 160 ? url : `open-meteo:${site.latitude},${site.longitude}:${day}`,
        };
      } else if (asset.assetType === 1 && dataset?.profile) {
        const profile = dataset.profile as ShipProfile;
        const entry = (dataset.legs as any[]).find((l) => legBounds(l.leg).start === num(report.periodStart));
        if (!entry) throw new Error("이 기간의 항차 기록을 찾지 못했습니다.");
        const reference = expectedSavingKg(profile, entry.leg);
        preview = {
          reference,
          evidence: { leg: entry.leg, profile, expectedSavingKg: reference },
          evidenceUri: `data/ship/${entry.leg.id}.report.json`,
        };
      } else {
        throw new Error("이 자산 유형의 검증 자료가 연결돼 있지 않습니다.");
      }
      if (preview.reference <= 0) throw new Error("기준값이 0입니다. 자료를 확인해 주세요.");
      setPreviews((p) => ({ ...p, [key]: preview }));
    } catch (err: any) {
      setPreviews((p) => ({ ...p, [key]: `${err?.message ?? err}` }));
    }
  };

  if (!isVerifier) {
    return (
      <div className="panel">
        <h3>{role.label}</h3>
        <p className="note">이 자산의 지정 검증기관이 아닙니다.</p>
      </div>
    );
  }

  return (
    <div className="panel">
      <h3>{role.label}</h3>
      <h4>검증 대기</h4>
      {waiting.length === 0 && <p className="note">검증을 기다리는 실적이 없습니다.</p>}
      {waiting.map((r) => {
        const key = r.publicKey.toBase58();
        const a = r.account;
        const preview = previews[key];
        const reported = num(a.metric);
        return (
          <div className="task column" key={key}>
            <div className="task-row">
              <div>
                <div>{period(a.periodStart, a.periodEnd)}</div>
                <div className="note">보고값 {metric(reported, unit)}</div>
              </div>
              <ActionButton kind="plain" label="기준값 계산" onRun={() => compute(key, a)} />
            </div>
            {preview === "loading" && <p className="note">독립 자료를 불러오는 중</p>}
            {typeof preview === "string" && preview !== "loading" && <p className="note warn">{preview}</p>}
            {preview && typeof preview === "object" && (
              <div className="preview">
                {preview.hours && <Sparkline hours={preview.hours} />}
                <dl className="facts tight">
                  <dt>기준값</dt>
                  <dd>{metric(preview.reference, unit)}</dd>
                  <dt>편차</dt>
                  <dd>
                    {((Math.abs(reported - preview.reference) / preview.reference) * 100).toFixed(1)}% (허용{" "}
                    {percentOfBps(asset.toleranceBps)})
                  </dd>
                </dl>
                <ActionButton
                  label="검증 결과 기록"
                  onRun={() =>
                    run("검증 기록", async () => {
                      const hash = await sha256Hex(JSON.stringify(preview.evidence));
                      return client.verifyReport(assetKey, num(a.index), preview.reference, bytesOfHex(hash), preview.evidenceUri);
                    })
                  }
                />
              </div>
            )}
          </div>
        );
      })}

      <h4>확인 필요</h4>
      {flagged.length === 0 && <p className="note">편차가 커서 멈춰 있는 실적이 없습니다.</p>}
      {flagged.map((r) => {
        const a = r.account;
        const reference = num(a.reference);
        const correctedRevenue = Math.round((num(a.revenue) * reference) / Math.max(1, num(a.metric)));
        return (
          <div className="task column" key={r.publicKey.toBase58()}>
            <div>
              <div>{period(a.periodStart, a.periodEnd)}</div>
              <div className="note">
                보고값 {metric(a.metric, unit)} · 기준값 {metric(reference, unit)} · 편차 {percentOfBps(a.deviationBps)}
              </div>
            </div>
            <div className="actions">
              <ActionButton
                label="기준값으로 고쳐 승인"
                onRun={() =>
                  run("정정 승인", async () => {
                    const hash = await sha256Hex(`corrected to reference ${reference}`);
                    return client.resolveReport(assetKey, num(a.index), true, reference, correctedRevenue, bytesOfHex(hash));
                  })
                }
              />
              <ActionButton
                kind="danger"
                label="반려"
                onRun={() =>
                  run("반려", async () => {
                    const hash = await sha256Hex(`rejected ${num(a.index)}`);
                    return client.resolveReport(assetKey, num(a.index), false, 0, 0, bytesOfHex(hash));
                  })
                }
              />
            </div>
            <p className="note">고쳐 승인하면 수익도 같은 비율로 줄어 {won(correctedRevenue)}이 됩니다.</p>
          </div>
        );
      })}
    </div>
  );
}

function Sparkline({ hours }: { hours: { time: string; wattsPerM2: number }[] }) {
  const max = Math.max(...hours.map((h) => h.wattsPerM2), 1);
  const width = 240;
  const height = 48;
  const bar = width / hours.length;
  return (
    <figure className="spark">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="시간별 일사량">
        {hours.map((h, i) => {
          const barHeight = (h.wattsPerM2 / max) * height;
          return <rect key={h.time} x={i * bar} y={height - barHeight} width={bar - 1} height={barHeight} fill="#7d93a5" />;
        })}
      </svg>
      <figcaption>Open-Meteo 시간별 일사량, 최대 {Math.round(max)} W/m²</figcaption>
    </figure>
  );
}

function OperatorPanel({ data }: { data: Loaded }) {
  const { role, run } = useApp();
  const { assetKey, holders } = data;
  const client = clientFor(role.key!);
  const [from, setFrom] = useState(holders[0]?.wallet.toBase58() ?? "");
  const [to, setTo] = useState(investorRoles[2].key!);
  const [units, setUnits] = useState(10);
  const [reason, setReason] = useState("법원 결정문 2026-0000");
  return (
    <div className="panel">
      <h3>{role.label}</h3>
      <h4>강제 이전</h4>
      <p className="note">
        법원 명령이나 키 분실처럼 보유자 서명 없이 옮겨야 할 때만 씁니다. 사유 문서의 해시가 함께 기록됩니다.
      </p>
      <label className="field">
        <span>보내는 보유자</span>
        <select value={from} onChange={(e) => setFrom(e.target.value)}>
          {holders.map((h) => (
            <option key={h.name} value={h.wallet.toBase58()}>
              {h.name} ({count(h.units)}좌)
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>받는 보유자</span>
        <select value={to} onChange={(e) => setTo(e.target.value)}>
          {investorRoles.map((r) => (
            <option key={r.id} value={r.key}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>좌수</span>
        <input type="number" min={1} value={units} onChange={(e) => setUnits(Math.max(0, Number(e.target.value)))} />
      </label>
      <label className="field">
        <span>사유</span>
        <input value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      <div className="actions">
        <ActionButton
          kind="danger"
          label="강제 이전 실행"
          disabled={!from || units <= 0}
          onRun={() =>
            run("강제 이전", async () => {
              const hash = await sha256Hex(reason);
              return client.forceTransfer(assetKey, new PublicKey(from), walletOf(to), units, bytesOfHex(hash));
            })
          }
        />
      </div>
      <p className="note">
        투자자 자격 관리는 <a href="#/holders">자격 관리</a> 화면에서 합니다. 마지막 갱신 {dateTime(Date.now() / 1000)}
      </p>
    </div>
  );
}
