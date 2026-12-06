import { ReportStatus } from "../../../sdk";
import { reader } from "../chain";
import { assetTypeName, count, metric, metricName, num, won } from "../format";
import { useApp, useLoad } from "../ui";

export function AssetList() {
  const { tick, role } = useApp();
  const { data, error, loading } = useLoad(async () => {
    const assets = await reader.fetchAssets();
    return Promise.all(
      assets.map(async (a) => {
        const reports = await reader.fetchReports(a.publicKey);
        const open = reports.filter(
          (r) => r.account.status !== ReportStatus.Settled && r.account.status !== ReportStatus.Rejected,
        ).length;
        return { ...a, reportCount: reports.length, open };
      }),
    );
  }, [tick]);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>등록 자산</h1>
          <p className="sub">
            부산의 실물자산을 등록하고, 자격 있는 투자자에게 수익권을 발행하고, 검증된 실적만큼 수익을 나눕니다.
          </p>
        </div>
        {role.kind === "issuer" && (
          <a className="btn primary" href="#/register">
            자산 등록
          </a>
        )}
      </header>

      {error && <p className="empty">불러오지 못했습니다. {error}</p>}
      {!data && loading && <p className="empty">불러오는 중</p>}
      {data && data.length === 0 && <p className="empty">등록된 자산이 없습니다.</p>}
      {data && data.length > 0 && (
        <div className="table-wrap">
          <table className="table assets">
            <thead>
              <tr>
                <th>자산</th>
                <th>유형</th>
                <th className="r">판매 좌수</th>
                <th className="r">검증된 누적 실적</th>
                <th className="r">누적 정산 수익</th>
                <th className="r">투자자 배분</th>
                <th className="r">실적 보고</th>
              </tr>
            </thead>
            <tbody>
              {data.map((a) => {
                const asset = a.account;
                return (
                  <tr key={a.publicKey.toBase58()} className="clickable" onClick={() => (window.location.hash = `/asset/${num(asset.id)}`)}>
                    <td>
                      <a href={`#/asset/${num(asset.id)}`} className="asset-name">
                        {asset.name}
                      </a>
                      <div className="note">{asset.location}</div>
                    </td>
                    <td>{assetTypeName(asset.assetType)}</td>
                    <td className="r">
                      {count(asset.unitsSold)} / {count(asset.totalUnits)}
                      <div className="note">{asset.offeringOpen ? "모집 중" : "모집 마감"}</div>
                    </td>
                    <td className="r">
                      {metric(asset.totalMetricVerified, asset.metricUnit)}
                      <div className="note">{metricName(asset.metricUnit)}</div>
                    </td>
                    <td className="r">{won(asset.totalRevenueSettled)}</td>
                    <td className="r">{won(asset.totalToInvestors)}</td>
                    <td className="r">
                      {a.reportCount}건
                      {a.open > 0 && <div className="note warn">처리 중 {a.open}건</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <section className="how">
        <h2>진행 순서</h2>
        <ol>
          <li>
            <strong>등록</strong> 승인받은 발행인이 자산과 서류 해시, 검증기관, 수익 배분 비율을 등록합니다.
          </li>
          <li>
            <strong>발행</strong> 보유 승인을 받은 투자자만 수익권을 청약합니다. 수익권 토큰은 플랫폼을 거쳐야만 옮길 수 있습니다.
          </li>
          <li>
            <strong>실적 검증</strong> 설비 실적이 기간별로 제출되면 검증기관이 독립 자료로 계산한 기준값과 대조합니다.
          </li>
          <li>
            <strong>정산</strong> 검증을 통과한 기간의 수익만 들어오고, 정해진 비율대로 나뉘어 좌수에 비례해 쌓입니다.
          </li>
        </ol>
      </section>
    </div>
  );
}
