import SwiftUI

struct HomeView: View {
    @EnvironmentObject private var store: Store

    var body: some View {
        Group {
            if let state = store.state {
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        SummaryCard(state: state)

                        SectionTitle(title: "투자할 수 있는 자산")
                        GlassEffectContainer(spacing: 14) {
                            VStack(spacing: 14) {
                                ForEach(state.assets) { asset in
                                    NavigationLink(value: asset.id) {
                                        AssetCard(asset: asset, held: store.holding(asset.id)?.units ?? 0)
                                    }
                                    .buttonStyle(.plain)
                                    .accessibilityIdentifier("asset-card-\(asset.id)")
                                }
                            }
                        }

                        SectionTitle(title: "방금 일어난 일")
                        VStack(alignment: .leading, spacing: 0) {
                            if state.activity.isEmpty {
                                Text("아직 기록이 없습니다.")
                                    .font(.subheadline)
                                    .foregroundStyle(Palette.dim)
                            }
                            ForEach(state.activity.prefix(4)) { item in
                                ActivityRow(item: item)
                                if item.id != state.activity.prefix(4).last?.id {
                                    Divider().overlay(Palette.hairline)
                                }
                            }
                        }
                        .glassCard(padding: 16)

                        Text("배당률은 지금까지 정산된 실적을 1년으로 환산한 값이며 앞으로의 수익을 약속하지 않습니다. 데모 환경이고 돈은 테스트 원화입니다.")
                            .font(.caption2)
                            .foregroundStyle(Palette.faint)
                            .padding(.horizontal, 4)
                    }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 24)
                }
                .refreshable { await store.refresh() }
            } else {
                LoadingOrError()
            }
        }
        .seaScreen()
        .navigationTitle("Pier")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) { AccountMenu() }
        }
        .navigationDestination(for: Int.self) { AssetDetailView(assetId: $0) }
    }
}

private struct SummaryCard: View {
    @EnvironmentObject private var store: Store
    var state: AppState

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 4) {
                Text("\(state.account.label)의 투자")
                    .font(.footnote)
                    .foregroundStyle(Palette.dim)
                Text(Fmt.won(state.portfolio.invested))
                    .font(.system(size: 34, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .contentTransition(.numericText())
            }
            Divider().overlay(Palette.hairline)
            HStack(alignment: .bottom) {
                Labeled(label: "받을 배당", value: Fmt.won(state.portfolio.claimable))
                AsyncButton {
                    await store.act("claim-all")
                } label: {
                    Text("받기")
                        .font(.subheadline.weight(.semibold))
                        .padding(.horizontal, 10)
                }
                .buttonStyle(.glassProminent)
                .disabled(state.portfolio.claimable <= 0)
            }
        }
        .glassCard(cornerRadius: 30, padding: 20)
    }
}

struct AssetCard: View {
    var asset: Asset
    var held: Int

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                TypeTag(text: Fmt.assetType(asset.assetType))
                Text(asset.location)
                    .font(.caption)
                    .foregroundStyle(Palette.dim)
                    .lineLimit(1)
            }
            Text(asset.name)
                .font(.headline)
                .multilineTextAlignment(.leading)

            HStack(alignment: .bottom) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(Fmt.yield(asset))
                        .font(.system(size: 24, weight: .bold, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(asset.annualYield == nil ? Palette.dim : Palette.up)
                    Text("최근 정산 실적을 1년으로 환산")
                        .font(.caption2)
                        .foregroundStyle(Palette.dim)
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 2) {
                    Text(Fmt.won(asset.unitPrice))
                        .font(.headline)
                        .monospacedDigit()
                    Text("1좌")
                        .font(.caption2)
                        .foregroundStyle(Palette.dim)
                }
            }

            ProgressView(value: min(1, asset.soldRatio))
                .tint(Palette.mint)

            HStack {
                Text("모집 \(Int((asset.soldRatio * 100).rounded()))%\(held > 0 ? " · 내 보유 \(Fmt.units(held))" : "")")
                Spacer()
                if let last = asset.reports.last {
                    Text(Fmt.period(last.start, last.end))
                    StatusChip(status: last.status)
                }
            }
            .font(.caption)
            .foregroundStyle(Palette.dim)
        }
        .glassCard()
        .contentShape(.rect(cornerRadius: 26))
    }
}
