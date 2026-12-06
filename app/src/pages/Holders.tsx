import { InvestorClass, InvestorStatus } from "../../../sdk";
import { clientFor, investorRoles, reader, walletOf } from "../chain";
import { dateTime } from "../format";
import { ActionButton, Address, useApp, useLoad } from "../ui";

export function Holders() {
  const { role, tick, run } = useApp();
  const { data } = useLoad(
    () =>
      Promise.all(
        investorRoles.map(async (r) => ({ role: r, wallet: walletOf(r.key!), record: await reader.fetchInvestor(walletOf(r.key!)) })),
      ),
    [tick],
  );
  const canEdit = role.kind === "operator";
  const kyc = clientFor("kyc");
  const statusName = (record: any) =>
    !record || record.status === InvestorStatus.None
      ? "기록 없음"
      : record.status === InvestorStatus.Approved
        ? record.class === InvestorClass.Professional
          ? "승인 (전문투자자)"
          : "승인 (일반투자자)"
        : "해제";

  return (
    <div className="page">
      <h1>보유 자격 관리</h1>
      <p className="sub">
        수익권은 자격 확인을 마친 지갑만 가질 수 있습니다. 자격이 해제되면 청약과 이전이 막히고, 이미 쌓인 배당은 받을 수 있습니다.
      </p>
      {!canEdit && <p className="note">자격을 바꾸려면 위에서 역할을 플랫폼 운영자로 바꾸세요.</p>}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>지갑</th>
              <th>주소</th>
              <th>상태</th>
              <th>갱신</th>
              {canEdit && <th>변경</th>}
            </tr>
          </thead>
          <tbody>
            {(data ?? []).map((row) => (
              <tr key={row.role.id}>
                <td>{row.role.label}</td>
                <td>
                  <Address value={row.wallet.toBase58()} />
                </td>
                <td>{statusName(row.record)}</td>
                <td>{row.record ? dateTime(row.record.updatedAt) : ""}</td>
                {canEdit && (
                  <td className="actions">
                    <ActionButton
                      kind="plain"
                      label="일반 승인"
                      onRun={() => run("자격 변경", () => kyc.setInvestor(row.wallet, InvestorStatus.Approved, InvestorClass.Retail))}
                    />
                    <ActionButton
                      kind="plain"
                      label="전문 승인"
                      onRun={() => run("자격 변경", () => kyc.setInvestor(row.wallet, InvestorStatus.Approved, InvestorClass.Professional))}
                    />
                    <ActionButton
                      kind="danger"
                      label="해제"
                      onRun={() => run("자격 변경", () => kyc.setInvestor(row.wallet, InvestorStatus.Revoked, row.record?.class ?? InvestorClass.Retail))}
                    />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
