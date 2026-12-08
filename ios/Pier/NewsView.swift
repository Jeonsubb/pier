import SwiftUI

/// What happened to the products: reports, checks, settlements and payouts.
struct NewsView: View {
    @EnvironmentObject private var store: Store

    private struct Day: Identifiable {
        var id: String
        var items: [Activity]
    }

    private func days(_ items: [Activity]) -> [Day] {
        var out: [Day] = []
        for item in items {
            let heading = Fmt.dayHeading(item.time)
            if let last = out.indices.last, out[last].id == heading {
                out[last].items.append(item)
            } else {
                out.append(Day(id: heading, items: [item]))
            }
        }
        return out
    }

    var body: some View {
        Group {
            if let state = store.state {
                Screen {
                    SectionHeader(title: "상품 현황")
                    ForEach(state.assets) { asset in
                        NavigationLink(value: AssetRoute(id: asset.id, section: asset.isOperating ? .verification : .info)) {
                            PipelineCard(asset: asset)
                        }
                        .buttonStyle(.plain)
                    }

                    SectionHeader(title: "소식")
                    if state.activity.isEmpty {
                        Card {
                            Text("아직 소식이 없어요.")
                                .font(Typo.label)
                                .foregroundStyle(Palette.dim)
                        }
                    }
                    ForEach(days(state.activity)) { day in
                        Card(padding: 16) {
                            Text(day.id)
                                .font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(Palette.dim)
                                .padding(.bottom, 2)
                            ForEach(day.items) { item in
                                ActivityRow(item: item)
                            }
                        }
                    }
                }
            } else {
                LoadingOrError()
            }
        }
        .navigationTitle("소식")
        .navigationBarTitleDisplayMode(.inline)
    }
}

/// Where each product stands: its issuance while it is being issued,
/// then its reports between submission and payout.
private struct PipelineCard: View {
    var asset: Asset

    private var subtitle: String {
        switch asset.stage {
        case .operating:
            return asset.pendingCount == 0 ? "제출된 실적이 모두 정산됐어요" : "처리 중인 실적 \(asset.pendingCount)건"
        case .review: return "서류 \(asset.docs.count)건 제출 · 발행 심사 중"
        case .upcoming: return "청약 시작 \(Fmt.deadline(asset.offeringStart))"
        case .offering: return "청약 마감 \(Fmt.deadline(asset.offeringEnd))"
        case .closing: return "청약 기간 종료 · 배정 대기"
        case .cancelled: return "최소 모집 미달 · 청약금 전액 환불"
        case .redeemed: return "만기 상환 완료 · 수익권 \(Fmt.units(asset.unitsRetired)) 소각"
        }
    }

    var body: some View {
        Card(padding: 16) {
            HStack(spacing: 12) {
                Thumb(asset: asset, size: 40)
                VStack(alignment: .leading, spacing: 2) {
                    Text(asset.name)
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(Palette.ink)
                        .lineLimit(1)
                    Text(subtitle)
                        .font(Typo.caption)
                        .foregroundStyle(Palette.dim)
                }
                Spacer()
                StageChip(asset: asset, withTime: false)
                Image(systemName: "chevron.right")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(Palette.dim)
            }
            if asset.isOperating {
                HStack(spacing: 8) {
                    stage("검증 대기", "\(asset.waiting.submitted)", active: asset.waiting.submitted > 0, tone: Palette.sub)
                    stage("확인 필요", "\(asset.waiting.flagged)", active: asset.waiting.flagged > 0, tone: Palette.warn)
                    stage("정산 대기", "\(asset.waiting.verified)", active: asset.waiting.verified > 0, tone: Palette.good)
                    stage("정산 완료", "\(asset.settledReports.count)", active: !asset.settledReports.isEmpty, tone: Palette.brand)
                }
                .padding(.top, 12)
            } else if asset.stage != .review {
                HStack(spacing: 8) {
                    stage("청약자", "\(asset.subscriberCount)명", active: asset.subscriberCount > 0, tone: Palette.ink)
                    stage(asset.subscriptionRatio > 1 ? "경쟁률" : "청약률",
                          asset.subscriptionRatio > 1 ? String(format: "%.2f : 1", asset.subscriptionRatio) : "\(Int((asset.subscriptionRatio * 100).rounded()))%",
                          active: asset.unitsRequested > 0, tone: Palette.brand)
                    stage("최소 모집", "\(Int((asset.minRatio * 100).rounded()))%", active: false, tone: Palette.ink)
                    stage("마감", asset.stage == .offering ? Fmt.timeLeft(asset.offeringEnd) : "종료", active: asset.stage == .offering, tone: Palette.brand)
                }
                .padding(.top, 12)
            }
        }
    }

    private func stage(_ label: String, _ figure: String, active: Bool, tone: Color) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(label)
                .font(.system(size: 11.5))
                .foregroundStyle(Palette.dim)
            Text(figure)
                .font(.system(size: 18, weight: .bold))
                .monospacedDigit()
                .foregroundStyle(active ? tone : Palette.dim.opacity(0.6))
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .contentTransition(.numericText())
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 9)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Palette.sunken, in: .rect(cornerRadius: 12))
    }
}
