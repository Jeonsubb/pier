import { PROGRAM_ID, connection, nameOfWallet } from "../chain";
import { dateTime } from "../format";
import { Address, useApp, useLoad } from "../ui";

const labels: Record<string, string> = {
  InitPlatform: "플랫폼 개설",
  SetIssuer: "발행인 자격 변경",
  SetInvestor: "투자자 자격 변경",
  CreateAsset: "자산 등록",
  Subscribe: "청약",
  CloseOffering: "모집 마감",
  WithdrawRaise: "모집금 인출",
  TransferUnits: "수익권 이전",
  ForceTransfer: "강제 이전",
  SubmitReport: "실적 제출",
  VerifyReport: "실적 검증",
  ResolveReport: "확인 필요 건 처리",
  SettleReport: "수익 정산",
  Claim: "배당 수령",
};

export function Activity() {
  const { tick } = useApp();
  const { data, loading } = useLoad(async () => {
    const signatures = await connection.getSignaturesForAddress(PROGRAM_ID, { limit: 40 });
    const txs = await connection.getTransactions(
      signatures.map((s) => s.signature),
      { maxSupportedTransactionVersion: 0, commitment: "confirmed" },
    );
    return signatures.map((s, i) => {
      const tx = txs[i];
      const logs = tx?.meta?.logMessages ?? [];
      const instruction = logs.map((l) => /Program log: Instruction: (\w+)/.exec(l)?.[1]).find(Boolean);
      const signer = tx?.transaction.message.staticAccountKeys?.[0];
      return {
        signature: s.signature,
        time: s.blockTime,
        failed: Boolean(s.err),
        label: instruction ? (labels[instruction] ?? instruction) : "기타",
        signer: signer ? nameOfWallet(signer) : "",
      };
    });
  }, [tick]);

  return (
    <div className="page">
      <h1>활동 기록</h1>
      <p className="sub">플랫폼 프로그램에 들어온 최근 거래입니다. 누가 무엇을 했는지 누구나 확인할 수 있습니다.</p>
      {!data && loading && <p className="empty">불러오는 중</p>}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>시각</th>
              <th>내용</th>
              <th>서명한 계정</th>
              <th>결과</th>
              <th>거래</th>
            </tr>
          </thead>
          <tbody>
            {(data ?? []).map((row) => (
              <tr key={row.signature}>
                <td>{dateTime(row.time)}</td>
                <td>{row.label}</td>
                <td>{row.signer}</td>
                <td>{row.failed ? "거부됨" : "기록됨"}</td>
                <td>
                  <Address kind="tx" value={row.signature} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
