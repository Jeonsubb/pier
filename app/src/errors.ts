// Turns program and wallet errors into plain sentences.

const messages: Record<string, string> = {
  Unauthorized: "이 계정에는 권한이 없습니다.",
  IssuerNotApproved: "승인된 발행인만 자산을 등록할 수 있습니다.",
  InvestorNotApproved: "보유 승인을 받지 않은 계좌입니다.",
  OfferingClosed: "청약을 받는 상품이 아닙니다.",
  NotEnoughUnits: "좌수가 부족합니다.",
  RetailCapExceeded: "일반투자자 1인당 한도를 넘습니다.",
  SplitsMustSumToWhole: "배분 비율의 합이 100%가 아닙니다.",
  SplitAccountsMismatch: "배분 대상 계좌가 자산 정보와 다릅니다.",
  WrongReportStatus: "지금 상태에서는 할 수 없는 처리입니다.",
  PeriodNotOver: "아직 끝나지 않은 기간은 제출할 수 없습니다.",
  PeriodOverlaps: "이미 제출된 기간과 겹칩니다.",
  NoUnitsOutstanding: "발행된 좌수가 없습니다.",
  NothingToClaim: "받을 배당이 없습니다.",
  StringTooLong: "입력한 글자가 너무 깁니다.",
  InvalidArgument: "입력값이 올바르지 않습니다.",
  MathOverflow: "계산 범위를 넘었습니다.",
  AccountNotInitialized: "보유 승인을 받지 않은 계좌입니다.",
  NotInOfferingWindow: "청약 기간이 아닙니다.",
  OfferingNotEnded: "청약 기간이 아직 끝나지 않았습니다.",
  WrongAssetStatus: "지금 발행 단계에서는 할 수 없는 처리입니다.",
  AlreadySettled: "이미 배정이 끝난 청약입니다.",
  UnitsLocked: "처분제한(질권·압류)이 걸린 수량은 옮길 수 없습니다.",
  SupplyMismatch: "발행 총량이 장부와 맞지 않습니다.",
  MissingDocuments: "제출된 서류가 없어 심사할 수 없습니다.",
};

export function explain(err: any): string {
  const code = err?.error?.errorCode?.code;
  if (code && messages[code]) return messages[code];
  const text = `${err?.message ?? err}`;
  for (const [key, message] of Object.entries(messages)) {
    if (text.includes(key)) return message;
  }
  if (text.includes("insufficient lamports")) return "거래 수수료로 쓸 SOL이 부족합니다.";
  if (text.includes("insufficient funds")) return "예치금이 부족합니다.";
  // A transaction that passed simulation but failed on chain, for example right at the close of a period.
  if (text.includes("Unknown action")) return "처리 중에 상태가 바뀌어 거래가 실패했습니다. 새로고침한 뒤 다시 시도해 주세요.";
  if (text.includes("frozen")) return "수익권 토큰은 플랫폼을 거치지 않고는 옮길 수 없습니다.";
  return text.length > 140 ? `${text.slice(0, 140)}…` : text;
}
