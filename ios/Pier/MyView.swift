import Charts
import SwiftUI

struct MyView: View {
    @EnvironmentObject private var store: Store
    @Binding var tab: AppTab

    private enum HistoryFilter: String, CaseIterable, Identifiable {
        case all = "전체"
        case subscribe = "청약"
        case dividend = "배당"
        case trade = "매매"
        case transfer = "이전"
        var id: String { rawValue }

        func matches(_ item: Activity) -> Bool {
            switch self {
            case .all: return true
            case .subscribe: return item.kind == "Subscribe" || item.kind == "SettleSubscription"
            case .dividend: return item.kind == "Claim" || item.kind == "RedeemAsset"
            case .trade: return item.kind == "BuyListing" || item.kind == "ListUnits" || item.kind == "CancelListing"
            case .transfer: return item.kind == "TransferUnits" || item.kind == "ForceTransfer"
            }
        }
    }

    @State private var filter: HistoryFilter = .all

    private struct Slice: Identifiable {
        var id: String
        var name: String
        var amount: Int
        var color: Color
    }

    private func slices(_ state: AppState) -> [Slice] {
        let tones = [Palette.brand, Palette.down, Palette.warn, Palette.up]
        var out: [Slice] = []
        for (i, holding) in state.portfolio.holdings.filter({ $0.units > 0 }).enumerated() {
            guard let asset = store.asset(holding.assetId) else { continue }
            out.append(Slice(id: "asset-\(asset.id)", name: asset.name, amount: holding.units * asset.unitPrice, color: tones[i % tones.count]))
        }
        if state.portfolio.pendingSubscriptions > 0 {
            out.append(Slice(id: "escrow", name: "청약 대기금", amount: state.portfolio.pendingSubscriptions, color: Palette.brand.opacity(0.35)))
        }
        if state.portfolio.balance > 0 {
            out.append(Slice(id: "cash", name: "예치금", amount: state.portfolio.balance, color: Palette.dim.opacity(0.45)))
        }
        return out
    }

    var body: some View {
        Group {
            if let state = store.state {
                let p = state.portfolio
                let parts = slices(state)
                let total = max(1, parts.reduce(0) { $0 + $1.amount })
                let history = state.activity.filter { $0.mine && filter.matches($0) }
                Screen {
                    Card {
                        Text("총 자산")
                            .font(.system(size: 15, weight: .medium))
                            .foregroundStyle(Palette.sub)
                        Text(Fmt.won(p.total))
                            .font(Typo.amount(32))
                            .tracking(-0.6)
                            .monospacedDigit()
                            .foregroundStyle(Palette.ink)
                            .contentTransition(.numericText())
                            .padding(.top, 4)
                        if p.earned > 0 {
                            Text("누적 배당 +\(Fmt.won(p.earned))\(p.earnedRatio.map { " (\(Fmt.pct($0, digits: 2)))" } ?? "")")
                                .font(.system(size: 15, weight: .medium))
                                .monospacedDigit()
                                .foregroundStyle(Palette.up)
                                .padding(.top, 4)
                        }

                        if !parts.isEmpty {
                            HStack(alignment: .center, spacing: 18) {
                                Chart(parts) { slice in
                                    SectorMark(
                                        angle: .value("금액", slice.amount),
                                        innerRadius: .ratio(0.62),
                                        angularInset: 1.5
                                    )
                                    .foregroundStyle(slice.color)
                                    .cornerRadius(3)
                                }
                                .chartLegend(.hidden)
                                .frame(width: 112, height: 112)

                                VStack(alignment: .leading, spacing: 9) {
                                    ForEach(parts) { slice in
                                        HStack(spacing: 7) {
                                            Circle().fill(slice.color).frame(width: 8, height: 8)
                                            Text(slice.name)
                                                .font(.system(size: 13))
                                                .foregroundStyle(Palette.sub)
                                                .lineLimit(1)
                                            Spacer(minLength: 4)
                                            Text("\(Int((Double(slice.amount) / Double(total) * 100).rounded()))%")
                                                .font(.system(size: 13, weight: .semibold))
                                                .monospacedDigit()
                                                .foregroundStyle(Palette.ink)
                                        }
                                    }
                                }
                            }
                            .padding(.top, 18)
                        }

                        Hairline().padding(.vertical, 16)
                        HStack(spacing: 8) {
                            StatTile(label: "투자 원금", value: Fmt.won(p.invested))
                            StatTile(label: "예치금", value: Fmt.won(p.balance))
                        }
                        if p.pendingSubscriptions > 0 {
                            InfoRow(label: "청약 대기금 · 마감 후 배정", value: Fmt.won(p.pendingSubscriptions), valueColor: Palette.brand)
                                .padding(.horizontal, 4)
                                .padding(.top, 6)
                        }
                    }

                    Card {
                        HStack {
                            VStack(alignment: .leading, spacing: 4) {
                                Text("받을 배당")
                                    .font(Typo.caption)
                                    .foregroundStyle(Palette.dim)
                                Text(Fmt.won(p.claimable))
                                    .font(Typo.amount(24))
                                    .monospacedDigit()
                                    .foregroundStyle(p.claimable > 0 ? Palette.up : Palette.ink)
                                    .contentTransition(.numericText())
                            }
                            Spacer()
                            AsyncButton {
                                await store.act("claim-all")
                            } label: {
                                Text("모두 받기")
                            }
                            .buttonStyle(PillButtonStyle(kind: .brand))
                            .disabled(p.claimable <= 0)
                        }
                        Hairline().padding(.vertical, 12)
                        InfoRow(label: "지금까지 받은 배당", value: Fmt.won(p.claimed))
                    }

                    SectionHeader(title: "보유 상품")
                    let held = p.holdings.filter { $0.units > 0 }
                    if held.isEmpty {
                        Card {
                            Text("아직 보유한 상품이 없어요.")
                                .font(Typo.label)
                                .foregroundStyle(Palette.dim)
                            Button("상품 둘러보기") { tab = .products }
                                .buttonStyle(PillButtonStyle(kind: .brand))
                                .padding(.top, 12)
                        }
                    }
                    ForEach(held) { holding in
                        if let asset = store.asset(holding.assetId) {
                            HoldingCard(asset: asset, holding: holding)
                        }
                    }

                    let myOrders = state.assets.compactMap { asset in
                        asset.listings.first { $0.seller == state.account.wallet }.map { (asset, $0) }
                    }
                    if !myOrders.isEmpty {
                        SectionHeader(title: "내 매도 주문")
                        Card(padding: 16) {
                            ForEach(myOrders, id: \.0.id) { asset, listing in
                                HStack(spacing: 12) {
                                    Thumb(asset: asset, size: 40)
                                    VStack(alignment: .leading, spacing: 3) {
                                        Text(asset.name)
                                            .font(.system(size: 15, weight: .semibold))
                                            .foregroundStyle(Palette.ink)
                                            .lineLimit(1)
                                        Text("\(Fmt.units(listing.units)) · 1좌 \(Fmt.won(listing.price)) (\(Fmt.change(listing.price, from: asset.unitPrice)))")
                                            .font(.system(size: 13))
                                            .monospacedDigit()
                                            .foregroundStyle(Palette.dim)
                                    }
                                    Spacer(minLength: 8)
                                    AsyncButton {
                                        await store.act("cancel-listing", ["assetId": asset.id])
                                    } label: {
                                        Text("취소")
                                    }
                                    .buttonStyle(PillButtonStyle(kind: .soft))
                                    .accessibilityIdentifier("my-cancel-listing-\(asset.id)")
                                }
                                .padding(.horizontal, 4)
                                .padding(.vertical, 8)
                            }
                        }
                        .accessibilityElement(children: .contain)
                        .accessibilityIdentifier("my-orders")
                    }

                    if !p.subscriptions.isEmpty {
                        SectionHeader(title: "청약 내역")
                        Card(padding: 16) {
                            let ordered = p.subscriptions.sorted { a, b in
                                if a.settled != b.settled { return !a.settled }
                                return a.assetId > b.assetId
                            }
                            ForEach(ordered) { subscription in
                                if let asset = store.asset(subscription.assetId) {
                                    NavigationLink(value: AssetRoute(id: asset.id)) {
                                        SubscriptionRow(asset: asset, subscription: subscription)
                                    }
                                    .buttonStyle(.plain)
                                    if subscription.id != ordered.last?.id {
                                        Hairline()
                                    }
                                }
                            }
                        }
                        .accessibilityIdentifier("subscription-list")
                    }

                    SectionHeader(title: "거래 내역")
                    Card(padding: 16) {
                        HStack(spacing: 8) {
                            ForEach(HistoryFilter.allCases) { item in
                                Button {
                                    withAnimation(.snappy) { filter = item }
                                } label: {
                                    Text(item.rawValue)
                                        .font(.system(size: 13, weight: .semibold))
                                        .foregroundStyle(filter == item ? Palette.surface : Palette.sub)
                                        .padding(.horizontal, 12)
                                        .frame(height: 32)
                                        .background(filter == item ? Palette.ink : Palette.sunken, in: .capsule)
                                }
                                .buttonStyle(.plain)
                            }
                            Spacer()
                        }
                        .padding(.bottom, 6)
                        if history.isEmpty {
                            Text("거래 내역이 없어요.")
                                .font(Typo.label)
                                .foregroundStyle(Palette.dim)
                                .padding(.vertical, 12)
                        }
                        ForEach(history) { item in
                            ActivityRow(item: item, personal: true)
                        }
                    }
                }
            } else {
                LoadingOrError()
            }
        }
        .navigationTitle("내 자산")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) { AccountMenu() }
        }
    }
}

/// One subscription and where it stands: waiting for the close, allocated, or refunded.
private struct SubscriptionRow: View {
    var asset: Asset
    var subscription: Subscription

    private var state: (String, String?, Chip.Tone) {
        if !subscription.settled {
            switch asset.stage {
            case .offering: return ("접수됨", "마감 \(Fmt.timeLeft(asset.offeringEnd))", .brand)
            case .cancelled: return ("발행 취소", "환불 대기", .bad)
            default: return ("배정 대기", nil, .warn)
            }
        }
        if subscription.allocated > 0 {
            return ("\(Fmt.units(subscription.allocated)) 배정",
                    subscription.refunded > 0 ? "\(Fmt.won(subscription.refunded)) 환불" : nil,
                    .good)
        }
        if asset.stage == .cancelled { return ("발행 취소", "전액 환불", .bad) }
        return ("배정 없음", "전액 환불", .neutral)
    }

    var body: some View {
        let s = state
        HStack(spacing: 12) {
            Thumb(asset: asset, size: 40)
            VStack(alignment: .leading, spacing: 3) {
                Text(asset.name)
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(Palette.ink)
                    .lineLimit(1)
                Text("\(Fmt.units(subscription.requested)) 청약 · \(Fmt.won(subscription.paid))")
                    .font(.system(size: 13))
                    .monospacedDigit()
                    .foregroundStyle(Palette.dim)
            }
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 4) {
                Chip(text: s.0, tone: s.2)
                if let detail = s.1 {
                    Text(detail)
                        .font(Typo.caption)
                        .monospacedDigit()
                        .foregroundStyle(Palette.dim)
                }
            }
        }
        .padding(.horizontal, 4)
        .padding(.vertical, 10)
        .contentShape(.rect)
    }
}

private struct HoldingCard: View {
    @EnvironmentObject private var store: Store
    var asset: Asset
    var holding: Holding

    var body: some View {
        let invested = holding.units * asset.unitPrice
        Card(padding: 16) {
            NavigationLink(value: AssetRoute(id: asset.id)) {
                HoldingRow(asset: asset, holding: holding)
            }
            .buttonStyle(.plain)
            if holding.locked > 0 {
                HStack(spacing: 6) {
                    Image(systemName: "lock.fill")
                        .font(.system(size: 11, weight: .semibold))
                    Text("처분제한 \(Fmt.units(holding.locked))")
                    Text("· 질권·압류로 이전할 수 없어요")
                        .foregroundStyle(Palette.dim)
                }
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(Palette.warn)
                .padding(.horizontal, 10)
                .padding(.vertical, 7)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Palette.warnSoft, in: .rect(cornerRadius: 10))
                .padding(.top, 4)
                .accessibilityIdentifier("locked-\(asset.id)")
            }
            if holding.listed > 0 {
                HStack(spacing: 6) {
                    Image(systemName: "tag.fill")
                        .font(.system(size: 11, weight: .semibold))
                    Text("매도 주문 \(Fmt.units(holding.listed))")
                    Text("· 팔리거나 취소할 때까지 묶여 있어요")
                        .foregroundStyle(Palette.dim)
                }
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(Palette.down)
                .padding(.horizontal, 10)
                .padding(.vertical, 7)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Palette.downSoft, in: .rect(cornerRadius: 10))
                .padding(.top, 4)
                .accessibilityIdentifier("listed-\(asset.id)")
            }
            HStack(spacing: 8) {
                StatTile(label: "배당수익률", value: Fmt.yield(asset), valueColor: asset.annualYield == nil ? Palette.dim : Palette.up)
                StatTile(label: "누적 배당", value: Fmt.won(holding.earned))
                StatTile(label: "수익률", value: invested > 0 ? Fmt.pct(Double(holding.earned) / Double(invested), digits: 2) : "0%")
            }
            .padding(.top, 8)
            HStack {
                Text("받을 배당")
                    .font(.system(size: 14))
                    .foregroundStyle(Palette.dim)
                Text(Fmt.won(holding.claimable))
                    .font(.system(size: 15, weight: .semibold))
                    .monospacedDigit()
                    .foregroundStyle(holding.claimable > 0 ? Palette.up : Palette.ink)
                    .contentTransition(.numericText())
                Spacer()
                AsyncButton {
                    await store.act("claim", ["assetId": asset.id])
                } label: {
                    Text("받기")
                }
                .buttonStyle(PillButtonStyle(kind: .soft))
                .disabled(holding.claimable <= 0)
            }
            .padding(.horizontal, 4)
            .padding(.top, 12)
        }
    }
}
