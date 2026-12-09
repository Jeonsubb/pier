import SwiftUI

// Cards built from fields the account server adds when the program keeps an
// operator bond and a verification record. Each renders nothing when its data
// is absent, so an older server still shows the rest of the screen.

/// The operator's performance bond.
struct ReserveCard: View {
    var asset: Asset

    var body: some View {
        if let reserve = asset.reserve {
            Card {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("운용사 보증금")
                            .font(Typo.heading)
                            .foregroundStyle(Palette.ink)
                        Text("운용사 몫의 \(Fmt.percent(bps: reserve.bps))를 정산 때마다 묶어 둬요")
                            .font(.system(size: 13))
                            .foregroundStyle(Palette.dim)
                    }
                    Spacer()
                    Image(systemName: "lock.shield.fill")
                        .font(.system(size: 16))
                        .foregroundStyle(Palette.brand)
                        .frame(width: 38, height: 38)
                        .background(Palette.brandSoft, in: .circle)
                }
                Text(Fmt.won(reserve.balance))
                    .font(Typo.amount(26))
                    .monospacedDigit()
                    .foregroundStyle(Palette.ink)
                    .contentTransition(.numericText())
                    .padding(.top, 10)
                VStack(spacing: 0) {
                    if reserve.withheldTotal > 0 {
                        InfoRow(label: "지금까지 적립한 금액", value: Fmt.won(reserve.withheldTotal))
                    }
                    InfoRow(label: "부풀린 실적으로 투자자에게 넘어간 금액", value: Fmt.won(reserve.slashedTotal),
                            valueColor: reserve.slashedTotal > 0 ? Palette.bad : Palette.ink)
                    InfoRow(label: "운용사에 돌려준 금액", value: Fmt.won(reserve.releasedTotal))
                }
                .padding(.top, 6)
                if !reserve.slashes.isEmpty {
                    Text("몰수 기록")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(Palette.sub)
                        .padding(.top, 10)
                    ForEach(reserve.slashes.suffix(5).reversed()) { slash in
                        HStack {
                            VStack(alignment: .leading, spacing: 1) {
                                Text(slash.period.isEmpty ? "#\(slash.index)" : slash.period)
                                    .font(.system(size: 14, weight: .medium))
                                    .foregroundStyle(Palette.ink)
                                if slash.deviationBps > 0 {
                                    Text("편차 \(Fmt.percent(bps: slash.deviationBps))로 과다 보고")
                                        .font(.system(size: 12))
                                        .foregroundStyle(Palette.dim)
                                }
                            }
                            Spacer()
                            Text("\(Fmt.won(slash.amount)) 투자자에게")
                                .font(.system(size: 14, weight: .semibold))
                                .monospacedDigit()
                                .foregroundStyle(Palette.bad)
                        }
                        .padding(.vertical, 6)
                    }
                }
                Text("검증기관이 부풀린 실적을 고쳐 승인하거나 반려하면, 그 차이만큼 보증금에서 떼어 투자자 배당에 더해요. 운용사가 수치를 부풀릴수록 손해를 보는 구조예요.")
                    .font(.system(size: 12.5))
                    .foregroundStyle(Palette.dim)
                    .lineSpacing(2)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 8)
            }
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("reserve-card")
        }
    }
}

/// How often this product's reports, and its issuer's, passed verification.
struct TrustCard: View {
    @EnvironmentObject private var store: Store
    var asset: Asset

    private var issuerRecord: IssuerTrust? {
        let all = store.state?.issuers ?? []
        return all.first { $0.name == asset.issuer } ?? (all.count == 1 ? all.first : nil)
    }

    var body: some View {
        if let trust = asset.trust {
            Card {
                Text("신뢰 이력")
                    .font(Typo.heading)
                    .foregroundStyle(Palette.ink)
                Text("체인에 남은 실적 기록으로 계산해요")
                    .font(.system(size: 13))
                    .foregroundStyle(Palette.dim)
                HStack(spacing: 8) {
                    StatTile(label: "검증 통과율", value: trust.passRate.map { Fmt.pct($0) } ?? "-")
                    StatTile(label: "평균 편차", value: Fmt.percent(bps: trust.avgDeviationBps))
                    StatTile(label: "보류·반려", value: "\(trust.flagged + trust.rejected)건")
                }
                .padding(.top, 12)
                HStack {
                    Text("제출 \(trust.reports)건 · 정산 \(trust.settled)건")
                    Spacer()
                    if trust.slashedTotal > 0 {
                        Text("보증금 몰수 \(Fmt.won(trust.slashedTotal))")
                            .foregroundStyle(Palette.bad)
                    }
                }
                .font(.system(size: 12.5))
                .monospacedDigit()
                .foregroundStyle(Palette.sub)
                .padding(.top, 10)
                if let issuer = issuerRecord {
                    Hairline().padding(.vertical, 10)
                    HStack(alignment: .firstTextBaseline) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(issuer.name)
                                .font(.system(size: 14, weight: .semibold))
                                .foregroundStyle(Palette.ink)
                            Text("운용 상품 \(issuer.assets)개 · 실적 \(issuer.reports)건")
                                .font(.system(size: 12.5))
                                .foregroundStyle(Palette.dim)
                        }
                        Spacer()
                        VStack(alignment: .trailing, spacing: 2) {
                            Text("통과율 \(issuer.passRate.map { Fmt.pct($0) } ?? "-")")
                                .font(.system(size: 14, weight: .semibold))
                                .monospacedDigit()
                                .foregroundStyle(Palette.ink)
                            Text("보류 \(issuer.flagged) · 반려 \(issuer.rejected)")
                                .font(.system(size: 12.5))
                                .monospacedDigit()
                                .foregroundStyle(Palette.dim)
                        }
                    }
                }
            }
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("trust-card")
        }
    }
}

/// Reference value of the verified carbon reduction, with its source.
struct CarbonValueCard: View {
    var asset: Asset

    var body: some View {
        if let carbon = asset.carbon, carbon.tonnes > 0 {
            Card(padding: 16) {
                HStack(alignment: .firstTextBaseline) {
                    Text("탄소 가치 (참고)")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(Palette.ink)
                    Spacer()
                    Text(Fmt.won(carbon.valueKrw))
                        .font(.system(size: 17, weight: .bold))
                        .monospacedDigit()
                        .foregroundStyle(Palette.ink)
                }
                Text("\(String(format: "%.1f", carbon.tonnes)) tCO₂ × \(carbon.refPriceLabel.isEmpty ? Fmt.won(carbon.refPriceKrwPerT) + "/t" : carbon.refPriceLabel)")
                    .font(.system(size: 13))
                    .monospacedDigit()
                    .foregroundStyle(Palette.sub)
                    .padding(.top, 4)
                Text("배당과 같은 검증 기록에서 나온 감축량을 참고 가격으로 환산했어요. \(carbon.note.isEmpty ? "배당으로 지급되지 않아요." : carbon.note + ".")\(carbon.source.isEmpty ? "" : " 출처: \(carbon.source)")")
                    .font(.system(size: 12))
                    .foregroundStyle(Palette.dim)
                    .lineSpacing(2)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 6)
            }
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("carbon-value-card")
        }
    }
}
