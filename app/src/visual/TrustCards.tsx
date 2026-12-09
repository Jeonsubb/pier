// Operator reserve, trust history and reference carbon value of a product.
import { bps, clock, compactWon, count, pct, won } from "../format";
import { Icon } from "../icons";
import { Asset } from "../model";
import { useStore } from "../store";
import { Card, InfoRow } from "../ui";
import { carbonOf, issuersOf, reserveOf, trustOf } from "./extras";

const share = (v: number | null) => (v == null ? "-" : pct(v, 0));

export function TrustCard({ asset }: { asset: Asset }) {
  const t = trustOf(asset);
  if (t.reports === 0) return null;
  const rate = t.passRate ?? 0;
  return (
    <Card>
      <div className="row-between">
        <h3 className="heading">이 상품의 신뢰 이력</h3>
        <span className="caption dim">체인 기록에서 계산</span>
      </div>
      <div className="trust-big">
        <strong className="num">{share(t.passRate)}</strong>
        <span className="caption dim">대조를 한 번에 통과한 실적</span>
      </div>
      <div className="trust-bar">
        <i className="pass" style={{ width: `${rate * 100}%` }} />
        <i className="held" style={{ width: `${(1 - rate) * 100}%` }} />
      </div>
      <div className="trust-grid num">
        <div>
          <span>제출</span>
          <b>{count(t.reports)}</b>
        </div>
        <div>
          <span>보류</span>
          <b className={t.flagged ? "v-warn" : ""}>{count(t.flagged)}</b>
        </div>
        <div>
          <span>반려</span>
          <b className={t.rejected ? "v-bad" : ""}>{count(t.rejected)}</b>
        </div>
        <div>
          <span>평균 편차</span>
          <b>{t.avgDeviationBps == null ? "-" : bps(Math.round(t.avgDeviationBps))}</b>
        </div>
      </div>
      {t.slashedTotal > 0 && <InfoRow label="몰수된 운용사 보증금" value={won(t.slashedTotal)} color="var(--bad)" />}
      <IssuerTrustRow name={asset.issuer} />
    </Card>
  );
}

function IssuerTrustRow({ name }: { name: string }) {
  const { state } = useStore();
  const issuer = issuersOf(state).find((i) => i.name === name);
  if (!issuer) return null;
  return (
    <div className="issuer-trust">
      <span className="rule-icon">
        <Icon name="bank" size={16} stroke={2} />
      </span>
      <div className="grow min0">
        <strong>{issuer.name}</strong>
        <p className="caption-13 dim num">
          상품 {count(issuer.assets)}개 · 실적 {count(issuer.reports)}건 · 통과율 {share(issuer.passRate)} · 보류 {count(issuer.flagged)} · 반려{" "}
          {count(issuer.rejected)}
          {issuer.slashedTotal > 0 ? ` · 몰수 ${compactWon(issuer.slashedTotal)}` : ""}
        </p>
      </div>
    </div>
  );
}

export function ReserveCard({ asset }: { asset: Asset }) {
  const reserve = reserveOf(asset);
  if (!reserve) return null;
  return (
    <Card>
      <div className="row-between">
        <h3 className="heading">운용사 실적 보증금</h3>
        <span className="rule-icon">
          <Icon name="shield" size={16} stroke={2} />
        </span>
      </div>
      <div className="trust-big">
        <strong className="num">{won(reserve.balance)}</strong>
        <span className="caption dim">지금 묶여 있는 금액</span>
      </div>
      <p className="caption-13 dim prose-tight">
        정산할 때마다 운용사 몫의 {bps(reserve.bps)}를 보증금으로 묶어 둬요. 부풀린 실적이 반려되면 이 보증금이 투자자 몫으로 넘어가고, 만기까지
        문제가 없으면 운용사에게 돌아가요.
      </p>
      {reserve.slashedTotal > 0 && <InfoRow label="투자자에게 넘어간 금액" value={won(reserve.slashedTotal)} color="var(--bad)" />}
      {reserve.releasedTotal > 0 && <InfoRow label="운용사에게 돌려준 금액" value={won(reserve.releasedTotal)} />}
      {reserve.slashes.length > 0 && (
        <div className="slash-list">
          {reserve.slashes.map((s, i) => (
            <div key={i} className="slash-row">
              <span>{s.period ?? `실적 #${s.index}`}</span>
              <span className="num v-bad">-{won(s.amount)}</span>
              {s.at ? <span className="caption dim num">{clock(s.at)}</span> : <span />}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

export function CarbonValueCard({ asset }: { asset: Asset }) {
  const carbon = carbonOf(asset);
  if (!carbon || carbon.tonnes <= 0) return null;
  return (
    <Card>
      <div className="row-between">
        <h3 className="heading">탄소 가치 (참고)</h3>
        <span className="co2-icon">
          <Icon name="leaf" size={18} stroke={2} />
        </span>
      </div>
      <div className="trust-big">
        <strong className="num v-good">{won(Math.round(carbon.valueKrw))}</strong>
        <span className="caption dim num">
          {carbon.tonnes.toLocaleString("ko-KR", { maximumFractionDigits: 1 })} t × {won(carbon.refPriceKrwPerT)}/t
        </span>
      </div>
      <p className="caption-13 dim prose-tight">
        배당과 같은 검증 자료에서 나온 감축량에 참고 가격을 곱한 값이에요. 배당에 더해지는 돈이 아니라, 같은 데이터로 탄소 시장에서 받을 수 있는
        가치를 가늠해 본 것이에요.
        {carbon.refPriceLabel ? ` 기준: ${carbon.refPriceLabel}.` : ""}
        {carbon.note ? ` ${carbon.note}.` : ""}
      </p>
      {carbon.source && (
        <a className="link-brand small" href={carbon.source.startsWith("http") ? carbon.source : undefined} target="_blank" rel="noreferrer">
          {carbon.source.startsWith("http") ? "가격 출처" : carbon.source}
        </a>
      )}
    </Card>
  );
}
