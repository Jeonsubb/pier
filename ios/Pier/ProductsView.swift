import SwiftUI

struct ProductsView: View {
    @EnvironmentObject private var store: Store

    private enum Filter: String, CaseIterable, Identifiable {
        case all = "전체"
        case open = "청약 중"
        case solar = "태양광"
        case ship = "선박"
        var id: String { rawValue }
    }

    @State private var filter: Filter = .all

    private func matches(_ asset: Asset) -> Bool {
        switch filter {
        case .all: return true
        case .open: return asset.open
        case .solar: return asset.assetType == 0
        case .ship: return asset.assetType == 1
        }
    }

    var body: some View {
        Group {
            if let state = store.state {
                let assets = state.assets
                    .filter(matches)
                    .sorted { ($0.annualYield ?? -1) > ($1.annualYield ?? -1) }
                Screen {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(Filter.allCases) { item in
                                Button {
                                    withAnimation(.snappy) { filter = item }
                                } label: {
                                    Text(item.rawValue)
                                        .font(.system(size: 14, weight: .semibold))
                                        .foregroundStyle(filter == item ? Palette.surface : Palette.sub)
                                        .padding(.horizontal, 14)
                                        .frame(height: 36)
                                        .background(filter == item ? Palette.ink : Palette.surface, in: .capsule)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(.horizontal, 4)
                    }

                    HStack {
                        Text("상품 \(assets.count)개")
                        Spacer()
                        Text("배당수익률 높은 순")
                    }
                    .font(Typo.caption)
                    .foregroundStyle(Palette.dim)
                    .padding(.horizontal, 6)
                    .padding(.top, 6)

                    Card(padding: 8) {
                        if assets.isEmpty {
                            Text("조건에 맞는 상품이 없어요.")
                                .font(Typo.label)
                                .foregroundStyle(Palette.dim)
                                .padding(12)
                        }
                        ForEach(assets) { asset in
                            NavigationLink(value: AssetRoute(id: asset.id)) {
                                ProductRow(asset: asset, held: store.holding(asset.id)?.units ?? 0)
                            }
                            .buttonStyle(.plain)
                            if asset.id != assets.last?.id {
                                Hairline().padding(.leading, 96)
                            }
                        }
                    }
                }
            } else {
                LoadingOrError()
            }
        }
        .navigationTitle("상품")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) { AccountMenu() }
        }
    }
}

private struct ProductRow: View {
    var asset: Asset
    var held: Int

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            Thumb(asset: asset, size: 72)
            VStack(alignment: .leading, spacing: 5) {
                HStack(spacing: 6) {
                    Chip(text: Fmt.assetType(asset.assetType), tone: .brand)
                    Chip(text: asset.open ? "청약 중" : "모집 마감", tone: .neutral)
                    if held > 0 { Chip(text: "보유", tone: .neutral) }
                }
                Text(asset.name)
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(Palette.ink)
                    .lineLimit(1)
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(Fmt.yield(asset))
                        .font(.system(size: 18, weight: .bold))
                        .monospacedDigit()
                        .foregroundStyle(asset.annualYield == nil ? Palette.dim : Palette.up)
                    Text(Fmt.cycle(asset.assetType))
                        .font(Typo.caption)
                        .foregroundStyle(Palette.dim)
                }
                HStack(spacing: 8) {
                    ProgressBar(value: asset.soldRatio, height: 4)
                        .frame(width: 96)
                    Text("\(Int((asset.soldRatio * 100).rounded()))% 모집")
                        .font(Typo.caption)
                        .monospacedDigit()
                        .foregroundStyle(Palette.sub)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(10)
        .contentShape(.rect)
    }
}
