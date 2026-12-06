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

                    SectionHeader(title: "청약할 수 있는 상품", trailing: "전체 보기") { tab = .products }
                    ForEach(state.assets.filter(\.open)) { asset in
                        NavigationLink(value: AssetRoute(id: asset.id)) {
                            OfferCard(asset: asset)
                        }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("offer-card-\(asset.id)")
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
            if held.isEmpty {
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
        }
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

/// Product on offer: photo, yield, and how much has been subscribed.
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
                    PhotoLabel(parts: [Fmt.assetType(asset.assetType), "청약 중"])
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
                        Text(Fmt.yield(asset))
                            .font(Typo.amount(24))
                            .monospacedDigit()
                            .foregroundStyle(asset.annualYield == nil ? Palette.dim : Palette.up)
                        Text("연 환산 배당수익률")
                            .font(Typo.caption)
                            .foregroundStyle(Palette.dim)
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
                VStack(alignment: .leading, spacing: 7) {
                    ProgressBar(value: asset.soldRatio)
                    HStack {
                        Text("\(Fmt.compactWon(asset.totalUnits * asset.unitPrice)) 중 \(Int((asset.soldRatio * 100).rounded()))% 모집")
                        Spacer()
                        Text("\(Fmt.units(asset.remainingUnits)) 남음")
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
