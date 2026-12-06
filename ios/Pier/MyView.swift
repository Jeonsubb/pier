import SwiftUI

struct MyView: View {
    @EnvironmentObject private var store: Store

    var body: some View {
        Group {
            if let state = store.state {
                let history = state.activity.filter(\.mine)
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        VStack(alignment: .leading, spacing: 16) {
                            VStack(alignment: .leading, spacing: 4) {
                                Text("투자 금액")
                                    .font(.footnote)
                                    .foregroundStyle(Palette.dim)
                                Text(Fmt.won(state.portfolio.invested))
                                    .font(.system(size: 34, weight: .bold, design: .rounded))
                                    .monospacedDigit()
                                    .contentTransition(.numericText())
                            }
                            Divider().overlay(Palette.hairline)
                            HStack(alignment: .top) {
                                Labeled(label: "받을 배당", value: Fmt.won(state.portfolio.claimable), valueColor: Palette.up)
                                Labeled(label: "받은 배당", value: Fmt.won(state.portfolio.claimed))
                                Labeled(label: "테스트 원화", value: Fmt.won(state.portfolio.balance))
                            }
                        }
                        .glassCard(cornerRadius: 30, padding: 20)

                        SectionTitle(title: "보유 자산")
                        if state.portfolio.holdings.isEmpty {
                            Text("아직 보유한 수익권이 없습니다.")
                                .font(.subheadline)
                                .foregroundStyle(Palette.dim)
                                .glassCard()
                        }
                        GlassEffectContainer(spacing: 14) {
                            VStack(spacing: 14) {
                                ForEach(state.portfolio.holdings) { holding in
                                    if let asset = store.asset(holding.assetId) {
                                        HoldingCard(asset: asset, holding: holding)
                                    }
                                }
                            }
                        }

                        SectionTitle(title: "거래 내역")
                        VStack(alignment: .leading, spacing: 0) {
                            if history.isEmpty {
                                Text("아직 거래 내역이 없습니다.")
                                    .font(.subheadline)
                                    .foregroundStyle(Palette.dim)
                            }
                            ForEach(history) { item in
                                ActivityRow(item: item, showAmount: true)
                                if item.id != history.last?.id {
                                    Divider().overlay(Palette.hairline)
                                }
                            }
                        }
                        .glassCard(padding: 16)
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
        .navigationTitle("내 자산")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) { AccountMenu() }
        }
        .navigationDestination(for: Int.self) { AssetDetailView(assetId: $0) }
    }
}

private struct HoldingCard: View {
    @EnvironmentObject private var store: Store
    var asset: Asset
    var holding: Holding

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            NavigationLink(value: asset.id) {
                VStack(alignment: .leading, spacing: 4) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(asset.name)
                            .font(.headline)
                            .multilineTextAlignment(.leading)
                        Spacer(minLength: 8)
                        Text(Fmt.won(holding.units * asset.unitPrice))
                            .font(.headline)
                            .monospacedDigit()
                    }
                    Text("\(Fmt.units(holding.units)) · \(Fmt.yield(asset)) · 받은 배당 \(Fmt.won(holding.claimed))")
                        .font(.caption)
                        .foregroundStyle(Palette.dim)
                }
            }
            .buttonStyle(.plain)
            Divider().overlay(Palette.hairline)
            HStack {
                Text("받을 배당")
                    .font(.subheadline)
                    .foregroundStyle(Palette.dim)
                Text(Fmt.won(holding.claimable))
                    .font(.subheadline.weight(.semibold))
                    .monospacedDigit()
                    .contentTransition(.numericText())
                Spacer()
                AsyncButton {
                    await store.act("claim", ["assetId": asset.id])
                } label: {
                    Text("받기").font(.subheadline.weight(.semibold))
                }
                .buttonStyle(.glass)
                .disabled(holding.claimable <= 0)
            }
        }
        .glassCard()
    }
}
