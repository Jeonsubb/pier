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
                    SectionHeader(title: "검증 현황")
                    ForEach(state.assets) { asset in
                        NavigationLink(value: AssetRoute(id: asset.id, section: .verification)) {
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

/// Where each product's reports stand between submission and payout.
private struct PipelineCard: View {
    var asset: Asset

    var body: some View {
        Card(padding: 16) {
            HStack(spacing: 12) {
                Thumb(asset: asset, size: 40)
                VStack(alignment: .leading, spacing: 2) {
                    Text(asset.name)
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(Palette.ink)
                        .lineLimit(1)
                    Text(asset.pendingCount == 0 ? "제출된 실적이 모두 정산됐어요" : "처리 중인 실적 \(asset.pendingCount)건")
                        .font(Typo.caption)
                        .foregroundStyle(Palette.dim)
                }
                Spacer()
                Image(systemName: "chevron.right")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(Palette.dim)
            }
            HStack(spacing: 8) {
                stage("검증 대기", asset.waiting.submitted, tone: Palette.sub)
                stage("확인 필요", asset.waiting.flagged, tone: Palette.warn)
                stage("정산 대기", asset.waiting.verified, tone: Palette.good)
                stage("정산 완료", asset.settledReports.count, tone: Palette.brand)
            }
            .padding(.top, 12)
        }
    }

    private func stage(_ label: String, _ count: Int, tone: Color) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(label)
                .font(.system(size: 11.5))
                .foregroundStyle(Palette.dim)
            Text("\(count)")
                .font(.system(size: 18, weight: .bold))
                .monospacedDigit()
                .foregroundStyle(count > 0 ? tone : Palette.dim.opacity(0.6))
                .contentTransition(.numericText())
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 9)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Palette.sunken, in: .rect(cornerRadius: 12))
    }
}
