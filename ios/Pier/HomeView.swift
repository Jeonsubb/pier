import SwiftUI

struct HomeView: View {
    @EnvironmentObject private var store: Store
    @Binding var tab: AppTab

    var body: some View {
        Group {
            if let state = store.state {
                Screen {
                    InvestmentCard(state: state, tab: $tab)
                    holdings(state)

                    let offers = state.assets.filter(\.isOffering).sorted { $0.offeringEnd < $1.offeringEnd }
                    SectionHeader(title: "청약할 수 있는 상품", trailing: "전체 보기") { tab = .products }
                    if offers.isEmpty {
                        Card {
                            Text("지금 청약을 받는 상품이 없어요.")
                                .font(Typo.label)
                                .foregroundStyle(Palette.dim)
                        }
                    }
                    ForEach(offers) { asset in
                        NavigationLink(value: AssetRoute(id: asset.id)) {
                            OfferCard(asset: asset)
                        }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("offer-card-\(asset.id)")
                    }

                    let operating = state.assets.filter(\.isOperating)
                    if !operating.isEmpty {
                        SectionHeader(title: "운용 중인 상품", trailing: "전체 보기") { tab = .products }
                        Card(padding: 8) {
                            ForEach(operating) { asset in
                                NavigationLink(value: AssetRoute(id: asset.id)) {
                                    OperatingRow(asset: asset)
                                }
                                .buttonStyle(.plain)
                                .accessibilityIdentifier("asset-row-\(asset.id)")
                                if asset.id != operating.last?.id {
                                    Hairline().padding(.leading, 70)
                                }
                            }
                        }
                    }

                    SectionHeader(title: "최근 소식", trailing: "전체 보기") { tab = .news }
                    Card(padding: 16) {
                        if state.activity.isEmpty {
                            Text("아직 소식이 없어요.")
                                .font(Typo.label)
                                .foregroundStyle(Palette.dim)
                        }
                        ForEach(state.activity.prefix(3)) { item in
                            ActivityRow(item: item)
                        }
                    }

                    Text("배당수익률은 지금까지 정산된 실적을 1년으로 환산한 값이며 앞으로의 수익을 보장하지 않습니다. 투자 전에 상품 정보와 유의사항을 확인해 주세요.")
                        .font(.system(size: 11.5))
                        .foregroundStyle(Palette.dim)
                        .padding(.horizontal, 4)
                        .padding(.top, 8)
                }
            } else {
                LoadingOrError()
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            Wordmark()
            ToolbarItem(placement: .topBarTrailing) { AccountMenu() }
        }
    }

    @ViewBuilder
    private func holdings(_ state: AppState) -> some View {
        let held = state.portfolio.holdings.filter { $0.units > 0 }
        let waiting = state.portfolio.subscriptions.filter { !$0.settled }
        Card(padding: 16) {
            HStack {
                Text("보유 상품")
                    .font(Typo.heading)
                    .foregroundStyle(Palette.ink)
                Spacer()
                if !held.isEmpty {
                    Text("\(held.count)개")
                        .font(Typo.label)
                        .foregroundStyle(Palette.dim)
                }
            }
            .padding(.horizontal, 4)
            .padding(.bottom, 6)
            if held.isEmpty && waiting.isEmpty {
                VStack(alignment: .leading, spacing: 12) {
                    Text("아직 보유한 상품이 없어요.\n청약 중인 상품을 둘러보세요.")
                        .font(Typo.label)
                        .foregroundStyle(Palette.dim)
                    Button("상품 둘러보기") { tab = .products }
                        .buttonStyle(PillButtonStyle(kind: .brand))
                }
                .padding(.horizontal, 4)
                .padding(.vertical, 6)
            }
            ForEach(held) { holding in
                if let asset = store.asset(holding.assetId) {
                    NavigationLink(value: AssetRoute(id: asset.id)) {
                        HoldingRow(asset: asset, holding: holding)
                    }
                    .buttonStyle(.plain)
                }
            }
            ForEach(waiting) { subscription in
                if let asset = store.asset(subscription.assetId) {
                    NavigationLink(value: AssetRoute(id: asset.id)) {
                        PendingRow(asset: asset, subscription: subscription)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }
}

/// A subscription waiting for its offering to close.
struct PendingRow: View {
    var asset: Asset
    var subscription: Subscription

    var body: some View {
        HStack(spacing: 12) {
            Thumb(asset: asset, size: 44)
                .opacity(0.75)
            VStack(alignment: .leading, spacing: 3) {
                Text(asset.name)
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(Palette.ink)
                    .lineLimit(1)
                Text("\(Fmt.units(subscription.requested)) 청약 · \(asset.stage == .offering ? "마감 \(Fmt.timeLeft(asset.offeringEnd))" : "배정 대기")")
                    .font(.system(size: 13))
                    .monospacedDigit()
                    .foregroundStyle(Palette.dim)
            }
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 3) {
                Text(Fmt.won(subscription.paid))
                    .font(.system(size: 16, weight: .semibold))
                    .monospacedDigit()
                    .foregroundStyle(Palette.ink)
                Chip(text: "청약 접수", tone: .brand)
            }
        }
        .padding(.horizontal, 4)
        .padding(.vertical, 9)
        .contentShape(.rect)
    }
}

/// A product that is already issued and paying out.
struct OperatingRow: View {
    var asset: Asset

    var body: some View {
        HStack(spacing: 12) {
            Thumb(asset: asset, size: 46)
            VStack(alignment: .leading, spacing: 3) {
                Text(asset.name)
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(Palette.ink)
                    .lineLimit(1)
                Text("\(Fmt.cycle(asset.assetType)) · 발행 \(Fmt.compactWon(asset.unitsSold * asset.unitPrice))")
                    .font(.system(size: 13))
                    .foregroundStyle(Palette.dim)
                    .lineLimit(1)
            }
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 2) {
                Text(Fmt.yield(asset))
                    .font(.system(size: 16, weight: .bold))
                    .monospacedDigit()
                    .foregroundStyle(asset.annualYield == nil ? Palette.dim : Palette.up)
                Text("배당수익률")
                    .font(Typo.caption)
                    .foregroundStyle(Palette.dim)
            }
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 10)
        .contentShape(.rect)
    }
}

/// Total at the top of the home screen, with cash and dividends to collect.
private struct InvestmentCard: View {
    @EnvironmentObject private var store: Store
    var state: AppState
    @Binding var tab: AppTab

    var body: some View {
        let p = state.portfolio
        Card {
            Button {
                tab = .my
            } label: {
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 3) {
                        Text("내 투자")
                            .font(.system(size: 15, weight: .medium))
                            .foregroundStyle(Palette.sub)
                        Image(systemName: "chevron.right")
                            .font(.system(size: 11, weight: .semibold))
                            .foregroundStyle(Palette.dim)
                    }
                    Text(Fmt.won(p.total))
                        .font(Typo.amount(32))
                        .tracking(-0.6)
                        .monospacedDigit()
                        .foregroundStyle(Palette.ink)
                        .contentTransition(.numericText())
                    if p.earned > 0 {
                        Text("누적 배당 +\(Fmt.won(p.earned))\(p.earnedRatio.map { " (\(Fmt.pct($0, digits: 2)))" } ?? "")")
                            .font(.system(size: 15, weight: .medium))
                            .monospacedDigit()
                            .foregroundStyle(Palette.up)
                            .contentTransition(.numericText())
                        if p.pendingSubscriptions > 0 {
                            Text("청약 대기금 \(Fmt.won(p.pendingSubscriptions)) 포함")
                                .font(.system(size: 13))
                                .monospacedDigit()
                                .foregroundStyle(Palette.dim)
                        }
                    } else {
                        Text("아직 받은 배당이 없어요")
                            .font(.system(size: 15))
                            .foregroundStyle(Palette.dim)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(.rect)
            }
            .buttonStyle(.plain)

            Hairline().padding(.vertical, 16)

            HStack {
                VStack(alignment: .leading, spacing: 3) {
                    Text("예치금")
                        .font(Typo.caption)
                        .foregroundStyle(Palette.dim)
                    Text(Fmt.won(p.balance))
                        .font(.system(size: 17, weight: .semibold))
                        .monospacedDigit()
                        .foregroundStyle(Palette.ink)
                        .contentTransition(.numericText())
                }
                Spacer()
                AsyncButton {
                    await store.act("faucet")
                } label: {
                    Text("채우기")
                }
                .buttonStyle(PillButtonStyle(kind: .soft))
                .accessibilityIdentifier("faucet")
            }
            HStack {
                VStack(alignment: .leading, spacing: 3) {
                    Text("받을 배당")
                        .font(Typo.caption)
                        .foregroundStyle(Palette.dim)
                    Text(Fmt.won(p.claimable))
                        .font(.system(size: 17, weight: .semibold))
                        .monospacedDigit()
                        .foregroundStyle(p.claimable > 0 ? Palette.up : Palette.ink)
                        .contentTransition(.numericText())
                }
                Spacer()
                AsyncButton {
                    await store.act("claim-all")
                } label: {
                    Text("받기")
                }
                .buttonStyle(PillButtonStyle(kind: .brand))
                .disabled(p.claimable <= 0)
                .accessibilityIdentifier("claim-all")
            }
            .padding(.top, 14)
        }
    }
}

/// A holding in a list: thumbnail and name on the left, value and gain on the right.
struct HoldingRow: View {
    var asset: Asset
    var holding: Holding

    var body: some View {
        let invested = holding.units * asset.unitPrice
        HStack(spacing: 12) {
            Thumb(asset: asset, size: 44)
            VStack(alignment: .leading, spacing: 3) {
                Text(asset.name)
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(Palette.ink)
                    .lineLimit(1)
                Text(Fmt.units(holding.units))
                    .font(.system(size: 13))
                    .monospacedDigit()
                    .foregroundStyle(Palette.dim)
            }
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 3) {
                Text(Fmt.won(invested))
                    .font(.system(size: 16, weight: .semibold))
                    .monospacedDigit()
                    .foregroundStyle(Palette.ink)
                GainText(amount: holding.earned, ratio: invested > 0 ? Double(holding.earned) / Double(invested) : nil)
            }
        }
        .padding(.horizontal, 4)
        .padding(.vertical, 9)
        .contentShape(.rect)
    }
}

/// Product on offer: photo, size of the offering, and how much has been subscribed.
struct OfferCard: View {
    var asset: Asset

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Image(ProductPhoto.name(for: asset))
                .resizable()
                .scaledToFill()
                .frame(height: 168)
                .frame(maxWidth: .infinity)
                .clipped()
                .overlay(alignment: .topLeading) {
                    PhotoLabel(parts: [Fmt.assetType(asset.assetType), "청약 중", Fmt.timeLeft(asset.offeringEnd)])
                        .padding(12)
                }

            VStack(alignment: .leading, spacing: 12) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(asset.name)
                        .font(.system(size: 18, weight: .bold))
                        .foregroundStyle(Palette.ink)
                        .lineLimit(1)
                    Text(asset.location)
                        .font(.system(size: 13))
                        .foregroundStyle(Palette.dim)
                }
                HStack(alignment: .lastTextBaseline) {
                    VStack(alignment: .leading, spacing: 1) {
                        if asset.annualYield != nil {
                            Text(Fmt.yield(asset))
                                .font(Typo.amount(24))
                                .monospacedDigit()
                                .foregroundStyle(Palette.up)
                            Text("연 환산 배당수익률")
                                .font(Typo.caption)
                                .foregroundStyle(Palette.dim)
                        } else {
                            Text(Fmt.compactWon(asset.totalUnits * asset.unitPrice))
                                .font(Typo.amount(24))
                                .monospacedDigit()
                                .foregroundStyle(Palette.ink)
                            Text("모집 금액")
                                .font(Typo.caption)
                                .foregroundStyle(Palette.dim)
                        }
                    }
                    Spacer()
                    VStack(alignment: .trailing, spacing: 1) {
                        Text(Fmt.won(asset.unitPrice))
                            .font(.system(size: 17, weight: .semibold))
                            .monospacedDigit()
                            .foregroundStyle(Palette.ink)
                        Text("1좌")
                            .font(Typo.caption)
                            .foregroundStyle(Palette.dim)
                    }
                }
                VStack(alignment: .leading, spacing: 6) {
                    SubscriptionBar(asset: asset)
                    HStack {
                        Text("\(Fmt.subscriptionLevel(asset)) · 최소 \(Int((asset.minRatio * 100).rounded()))%")
                        Spacer()
                        Text("마감 \(Fmt.deadline(asset.offeringEnd))")
                    }
                    .font(Typo.caption)
                    .monospacedDigit()
                    .foregroundStyle(Palette.sub)
                }
            }
            .padding(18)
        }
        .background(Palette.surface)
        .clipShape(.rect(cornerRadius: 24))
        .contentShape(.rect(cornerRadius: 24))
    }
}
