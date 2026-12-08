import SwiftUI

struct ProductsView: View {
    @EnvironmentObject private var store: Store

    private enum Filter: String, CaseIterable, Identifiable {
        case all = "전체"
        case open = "청약 중"
        case operating = "운용 중"
        case solar = "태양광"
        case ship = "선박"
        var id: String { rawValue }
    }

    @State private var filter: Filter = .all

    private func matches(_ asset: Asset) -> Bool {
        switch filter {
        case .all: return true
        case .open: return asset.isOffering
        case .operating: return asset.isOperating
        case .solar: return asset.assetType == 0
        case .ship: return asset.assetType == 1
        }
    }

    /// Offerings first (closing soonest first), then products paying out (best yield first),
    /// then those waiting for review or allocation, then cancelled ones.
    private func order(_ a: Asset, _ b: Asset) -> Bool {
        func rank(_ asset: Asset) -> Int {
            switch asset.stage {
            case .offering: return 0
            case .operating: return 1
            case .closing: return 2
            case .upcoming, .review: return 3
            case .cancelled, .redeemed: return 4
            }
        }
        if rank(a) != rank(b) { return rank(a) < rank(b) }
        if a.isOffering { return a.offeringEnd < b.offeringEnd }
        if (a.annualYield ?? -1) != (b.annualYield ?? -1) { return (a.annualYield ?? -1) > (b.annualYield ?? -1) }
        return a.id < b.id
    }

    var body: some View {
        Group {
            if let state = store.state {
                let assets = state.assets
                    .filter(matches)
                    .sorted(by: order)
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
                        Text("청약 중인 상품 먼저")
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
                                ProductRow(asset: asset, held: store.holding(asset.id)?.units ?? 0,
                                           subscribed: store.subscription(asset.id).map { !$0.settled } ?? false)
                            }
                            .buttonStyle(.plain)
                            .accessibilityIdentifier("product-row-\(asset.id)")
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
    var subscribed: Bool

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            Thumb(asset: asset, size: 72)
            VStack(alignment: .leading, spacing: 5) {
                HStack(spacing: 6) {
                    Chip(text: Fmt.assetType(asset.assetType), tone: .neutral)
                    StageChip(asset: asset)
                    if held > 0 { Chip(text: "보유", tone: .neutral) }
                    if subscribed { Chip(text: "청약함", tone: .neutral) }
                }
                Text(asset.name)
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(Palette.ink)
                    .lineLimit(1)
                detail
            }
            Spacer(minLength: 0)
        }
        .padding(10)
        .contentShape(.rect)
    }

    @ViewBuilder
    private var detail: some View {
        switch asset.stage {
        case .offering, .closing, .upcoming:
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(Fmt.compactWon(asset.totalUnits * asset.unitPrice))
                    .font(.system(size: 18, weight: .bold))
                    .monospacedDigit()
                    .foregroundStyle(Palette.ink)
                Text("모집 · 마감 \(Fmt.deadline(asset.offeringEnd))")
                    .font(Typo.caption)
                    .foregroundStyle(Palette.dim)
            }
            HStack(spacing: 8) {
                SubscriptionBar(asset: asset, height: 4)
                    .frame(width: 96)
                Text(Fmt.subscriptionLevel(asset))
                    .font(Typo.caption)
                    .monospacedDigit()
                    .foregroundStyle(Palette.sub)
            }
        case .operating:
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(Fmt.yield(asset))
                    .font(.system(size: 18, weight: .bold))
                    .monospacedDigit()
                    .foregroundStyle(asset.annualYield == nil ? Palette.dim : Palette.up)
                Text(Fmt.cycle(asset.assetType))
                    .font(Typo.caption)
                    .foregroundStyle(Palette.dim)
            }
            Text("발행 \(Fmt.units(asset.unitsSold)) · \(Fmt.compactWon(asset.unitsSold * asset.unitPrice))")
                .font(Typo.caption)
                .monospacedDigit()
                .foregroundStyle(Palette.sub)
        case .review:
            Text("서류 \(asset.docs.count)건 제출 · 전자등록기관 발행 심사 중")
                .font(Typo.caption)
                .foregroundStyle(Palette.sub)
        case .cancelled:
            Text("최소 모집 미달로 발행 취소 · 청약금 전액 환불")
                .font(Typo.caption)
                .foregroundStyle(Palette.sub)
        case .redeemed:
            Text("만기 상환 \(Fmt.won(asset.redemptionAmount)) · 수익권 \(Fmt.units(asset.unitsRetired)) 소각")
                .font(Typo.caption)
                .monospacedDigit()
                .foregroundStyle(Palette.sub)
        }
    }
}
