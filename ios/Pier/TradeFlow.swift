import SwiftUI

/// Trading between approved holders after issuance.
///
/// A holder posts a sell order at a price per unit. A buyer takes it, and the
/// program moves the payment and the units in the same instruction: either both
/// happen or neither does (delivery versus payment). The buyer's approval and
/// the retail limit are checked like any other transfer.

// MARK: Market tab

struct MarketSection: View {
    @EnvironmentObject private var store: Store
    var asset: Asset
    var holding: Holding?
    var onBuy: (String?) -> Void
    var onSell: () -> Void
    var onTransfer: () -> Void

    private var mine: String { store.state?.account.wallet ?? "" }

    var body: some View {
        if asset.isOperating {
            orderBook
            myUnits
            recentTrades
            howItWorks
        } else {
            Card {
                Text(asset.isRedeemed ? "만기 상환이 끝나 거래가 닫혔어요" : "운용 중인 상품만 사고팔 수 있어요")
                    .font(Typo.heading)
                    .foregroundStyle(Palette.ink)
                Text(asset.isRedeemed
                     ? "수익권은 소각됐고, 상환금은 배당처럼 받을 수 있어요."
                     : "발행이 끝나면 보유 승인을 받은 계좌끼리 사고팔 수 있어요.")
                    .font(.system(size: 14))
                    .foregroundStyle(Palette.dim)
                    .padding(.top, 6)
            }
        }
    }

    // MARK: Order book

    private var orderBook: some View {
        let maxUnits = max(1, asset.listings.map(\.units).max() ?? 1)
        return Card(padding: 16) {
            HStack(alignment: .firstTextBaseline) {
                Text("매도 호가")
                    .font(Typo.heading)
                    .foregroundStyle(Palette.ink)
                Spacer()
                Text("발행가 \(Fmt.won(asset.unitPrice)) 대비")
                    .font(Typo.caption)
                    .foregroundStyle(Palette.dim)
            }
            .padding(.horizontal, 4)
            .padding(.bottom, 8)
            if asset.listings.isEmpty {
                Text("지금 나온 매도 주문이 없어요.")
                    .font(Typo.label)
                    .foregroundStyle(Palette.dim)
                    .padding(.horizontal, 4)
                    .padding(.vertical, 10)
            }
            ForEach(asset.listings) { listing in
                let isMine = listing.seller == mine
                Button {
                    if !isMine { onBuy(listing.seller) }
                } label: {
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(Fmt.won(listing.price))
                                .font(.system(size: 17, weight: .bold))
                                .monospacedDigit()
                                .foregroundStyle(priceColor(listing.price))
                            Text(Fmt.change(listing.price, from: asset.unitPrice))
                                .font(.system(size: 12, weight: .medium))
                                .monospacedDigit()
                                .foregroundStyle(priceColor(listing.price))
                        }
                        .frame(width: 96, alignment: .leading)
                        ZStack(alignment: .leading) {
                            GeometryReader { proxy in
                                RoundedRectangle(cornerRadius: 4)
                                    .fill(Palette.downSoft)
                                    .frame(width: max(6, proxy.size.width * CGFloat(listing.units) / CGFloat(maxUnits)))
                            }
                            Text(Fmt.units(listing.units))
                                .font(.system(size: 14, weight: .semibold))
                                .monospacedDigit()
                                .foregroundStyle(Palette.ink)
                                .padding(.leading, 8)
                        }
                        .frame(height: 30)
                        VStack(alignment: .trailing, spacing: 2) {
                            if isMine {
                                Chip(text: "내 주문", tone: .brand)
                            } else {
                                Text(listing.sellerLabel)
                                    .font(.system(size: 13))
                                    .foregroundStyle(Palette.sub)
                                    .lineLimit(1)
                            }
                        }
                        .frame(width: 84, alignment: .trailing)
                    }
                    .padding(.horizontal, 4)
                    .padding(.vertical, 8)
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier(isMine ? "listing-mine" : "listing-\(listing.sellerLabel)")
                if isMine {
                    HStack {
                        Text("매도 주문에 걸린 \(Fmt.units(listing.units))는 다른 곳으로 옮길 수 없어요.")
                            .font(Typo.caption)
                            .foregroundStyle(Palette.dim)
                        Spacer()
                        AsyncButton {
                            await store.act("cancel-listing", ["assetId": asset.id])
                        } label: {
                            Text("주문 취소")
                        }
                        .buttonStyle(PillButtonStyle(kind: .soft))
                        .accessibilityIdentifier("cancel-listing")
                    }
                    .padding(.horizontal, 4)
                    .padding(.bottom, 6)
                }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("order-book")
    }

    private func priceColor(_ price: Int) -> Color {
        price > asset.unitPrice ? Palette.up : price < asset.unitPrice ? Palette.down : Palette.ink
    }

    // MARK: My units

    private var myUnits: some View {
        let held = holding?.units ?? 0
        let locked = holding?.locked ?? 0
        let listed = holding?.listed ?? 0
        return Card(padding: 16) {
            Text("내 수익권")
                .font(Typo.heading)
                .foregroundStyle(Palette.ink)
                .padding(.horizontal, 4)
                .padding(.bottom, 6)
            InfoRow(label: "보유", value: Fmt.units(held), bold: true)
            if listed > 0 { InfoRow(label: "매도 주문 중", value: Fmt.units(listed), valueColor: Palette.down) }
            if locked > 0 { InfoRow(label: "처분제한", value: Fmt.units(locked), valueColor: Palette.warn) }
            InfoRow(label: "팔거나 옮길 수 있는 수량", value: Fmt.units(holding?.transferable ?? 0))
            HStack(spacing: 8) {
                Button("매도 주문") { onSell() }
                    .buttonStyle(PillButtonStyle(kind: .brand))
                    .disabled((holding?.transferable ?? 0) <= 0)
                Button("보유자 간 이전") { onTransfer() }
                    .buttonStyle(PillButtonStyle(kind: .soft))
                    .disabled(held <= 0)
                    .accessibilityIdentifier("open-transfer")
                Spacer()
            }
            .padding(.top, 10)
            .padding(.horizontal, 4)
        }
    }

    // MARK: Recent trades

    @ViewBuilder
    private var recentTrades: some View {
        let trades = (store.state?.activity ?? []).filter { $0.kind == "BuyListing" && $0.assetAddress == asset.address }
        if !trades.isEmpty {
            Card(padding: 16) {
                Text("최근 체결")
                    .font(Typo.heading)
                    .foregroundStyle(Palette.ink)
                    .padding(.horizontal, 4)
                    .padding(.bottom, 4)
                ForEach(trades.prefix(5)) { item in
                    ActivityRow(item: item)
                }
            }
        }
    }

    private var howItWorks: some View {
        Card {
            Text("거래는 이렇게 처리돼요")
                .font(Typo.heading)
                .foregroundStyle(Palette.ink)
            VStack(alignment: .leading, spacing: 6) {
                bullet("대금과 수익권이 한 거래 안에서 함께 움직여요. 하나라도 실패하면 둘 다 취소돼요.")
                bullet("사는 쪽도 보유 승인과 일반투자자 1인당 한도(\(Fmt.units(asset.retailCapUnits)))를 확인받아요.")
                bullet("배당은 보유한 기간만큼 나뉘어요. 거래 전까지 쌓인 배당은 파는 쪽에 남아요.")
            }
            .padding(.top, 8)
        }
    }

    private func bullet(_ text: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text("·")
            Text(text).fixedSize(horizontal: false, vertical: true)
        }
        .font(.system(size: 13))
        .foregroundStyle(Palette.sub)
        .lineSpacing(2)
    }
}

// MARK: Buy

struct BuyFlow: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    var asset: Asset
    var preferredSeller: String?

    private enum Step {
        case quantity
        case confirm
        case done(ActionResult)
    }

    @State private var step: Step = .quantity
    @State private var units = 0
    @State private var seller: String?
    @State private var submitting = false
    @State private var bounce = false
    /// What was bought, kept for the result screen after the listing changes.
    @State private var bought: (units: Int, price: Int, sellerLabel: String)?

    private var live: Asset { store.asset(asset.id) ?? asset }
    private var portfolio: Portfolio? { store.state?.portfolio }
    private var mine: String { store.state?.account.wallet ?? "" }
    private var held: Int { store.holding(asset.id)?.units ?? 0 }

    private var listings: [Listing] { live.listings.filter { $0.seller != mine && $0.units > 0 } }
    private var listing: Listing? {
        listings.first { $0.seller == (seller ?? preferredSeller) } ?? listings.first
    }
    private var price: Int { listing?.price ?? live.unitPrice }
    private var cost: Int { units * price }

    private var capLeft: Int? {
        guard let portfolio, portfolio.approved, !portfolio.professional, live.retailCapUnits > 0 else { return nil }
        return max(0, live.retailCapUnits - held)
    }

    private var maxUnits: Int {
        var limit = min(listing?.units ?? 0, (portfolio?.balance ?? 0) / max(1, price))
        if let capLeft { limit = min(limit, capLeft) }
        return max(0, limit)
    }

    private var problem: String? {
        guard units > 0 else { return nil }
        if units > (listing?.units ?? 0) { return "이 주문에는 \(Fmt.units(listing?.units ?? 0))만 남아 있어요" }
        if let capLeft, units > capLeft { return "일반투자자는 1인당 \(Fmt.units(live.retailCapUnits))까지 보유할 수 있어요" }
        if cost > (portfolio?.balance ?? 0) { return "예치금이 부족해요" }
        return nil
    }

    var body: some View {
        NavigationStack {
            Group {
                switch step {
                case .quantity: quantityStep
                case .confirm: confirmStep
                case .done(let result): doneStep(result)
                }
            }
            .background(Palette.surface)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    if case .done = step {
                        EmptyView()
                    } else {
                        HStack(spacing: 8) {
                            Thumb(asset: live, size: 24)
                            Text("\(live.name) 매수")
                                .font(.system(size: 15, weight: .semibold))
                                .lineLimit(1)
                        }
                    }
                }
                ToolbarItem(placement: .cancellationAction) {
                    if case .confirm = step {
                        Button {
                            withAnimation(.snappy) { step = .quantity }
                        } label: {
                            Image(systemName: "chevron.left")
                        }
                    } else if case .quantity = step {
                        Button {
                            dismiss()
                        } label: {
                            Image(systemName: "xmark")
                        }
                    }
                }
            }
        }
        .presentationDetents([.large])
        .interactiveDismissDisabled(submitting)
        .hostsTxProgress()
    }

    // MARK: Quantity

    private var quantityStep: some View {
        VStack(spacing: 0) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(listings) { item in
                        let picked = item.seller == listing?.seller
                        Button {
                            withAnimation(.snappy(duration: 0.15)) { seller = item.seller }
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(Fmt.won(item.price))
                                    .font(.system(size: 15, weight: .bold))
                                    .monospacedDigit()
                                    .foregroundStyle(item.price > live.unitPrice ? Palette.up : item.price < live.unitPrice ? Palette.down : Palette.ink)
                                Text("\(Fmt.units(item.units)) · \(item.sellerLabel)")
                                    .font(.system(size: 12))
                                    .monospacedDigit()
                                    .foregroundStyle(Palette.dim)
                            }
                            .padding(.horizontal, 12)
                            .padding(.vertical, 8)
                            .background(picked ? Palette.brandSoft : Palette.sunken, in: .rect(cornerRadius: 12))
                            .overlay(RoundedRectangle(cornerRadius: 12).stroke(picked ? Palette.brand : .clear, lineWidth: 1.5))
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal, 20)
            }
            .padding(.top, 8)

            VStack(spacing: 8) {
                Text("1좌 \(Fmt.won(price))에 몇 좌 살까요?")
                    .font(.system(size: 16, weight: .medium))
                    .foregroundStyle(Palette.sub)
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text(units > 0 ? Fmt.number(units) : "0")
                        .font(.system(size: 52, weight: .bold))
                        .tracking(-1)
                        .monospacedDigit()
                        .foregroundStyle(units > 0 ? Palette.ink : Palette.dim.opacity(0.6))
                        .contentTransition(.numericText())
                    Text("좌")
                        .font(.system(size: 26, weight: .semibold))
                        .foregroundStyle(units > 0 ? Palette.ink : Palette.dim.opacity(0.6))
                }
                .accessibilityIdentifier("order-units")
                if let problem {
                    Text(problem)
                        .font(.system(size: 15, weight: .medium))
                        .foregroundStyle(Palette.bad)
                } else {
                    Text(units > 0 ? Fmt.won(cost) : "주문에 남은 수량 \(Fmt.units(listing?.units ?? 0))")
                        .font(.system(size: 17, weight: .medium))
                        .monospacedDigit()
                        .foregroundStyle(Palette.sub)
                        .contentTransition(.numericText())
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)

            VStack(spacing: 14) {
                HStack {
                    Text("주문 가능 \(Fmt.won(portfolio?.balance ?? 0))")
                    Spacer()
                    Text("최대 \(Fmt.units(maxUnits))")
                }
                .font(.system(size: 13))
                .monospacedDigit()
                .foregroundStyle(Palette.dim)

                HStack(spacing: 8) {
                    quick("+10좌") { units = min(units + 10, 9_999_999) }
                    quick("+100좌") { units = min(units + 100, 9_999_999) }
                    quick("최대") { units = maxUnits }
                }

                if portfolio?.approved != true {
                    Text("보유 승인을 받지 않은 계좌예요. 매수하면 거부돼요.")
                        .font(.system(size: 13))
                        .foregroundStyle(Palette.warn)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }

                Keypad { key in
                    withAnimation(.snappy(duration: 0.15)) { apply(key) }
                }

                Button("다음") {
                    withAnimation(.snappy) { step = .confirm }
                }
                .buttonStyle(FillButtonStyle(color: Palette.up))
                .disabled(units <= 0 || problem != nil || listing == nil)
                .accessibilityIdentifier("order-next")
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 12)
        }
    }

    private func quick(_ title: String, _ action: @escaping () -> Void) -> some View {
        Button {
            withAnimation(.snappy(duration: 0.15)) { action() }
        } label: {
            Text(title)
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(Palette.sub)
                .frame(maxWidth: .infinity, minHeight: 38)
                .background(Palette.sunken, in: .rect(cornerRadius: 10))
        }
        .buttonStyle(.plain)
    }

    private func apply(_ key: String) {
        switch key {
        case "delete": units /= 10
        case "00": units = min(units * 100, 9_999_999)
        default:
            if let digit = Int(key) { units = min(units * 10 + digit, 9_999_999) }
        }
    }

    // MARK: Confirm

    private var confirmStep: some View {
        VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 6) {
                Text("\(Fmt.units(units))를\n살게요")
                    .font(.system(size: 26, weight: .bold))
                    .foregroundStyle(Palette.ink)
                    .lineSpacing(2)
                Text("내용을 확인해 주세요")
                    .font(.system(size: 15))
                    .foregroundStyle(Palette.dim)
            }
            .padding(.top, 12)

            VStack(spacing: 0) {
                InfoRow(label: "상품", value: live.name)
                InfoRow(label: "파는 사람", value: listing?.sellerLabel ?? "")
                InfoRow(label: "1좌 가격", value: "\(Fmt.won(price)) (\(Fmt.change(price, from: live.unitPrice)))")
                InfoRow(label: "수량", value: Fmt.units(units))
                Hairline().padding(.vertical, 8)
                InfoRow(label: "대금", value: Fmt.won(cost), bold: true)
                InfoRow(label: "거래 후 예치금", value: Fmt.won(max(0, (portfolio?.balance ?? 0) - cost)))
                InfoRow(label: "거래 후 보유", value: Fmt.units(held + units))
            }
            .padding(16)
            .background(Palette.sunken, in: .rect(cornerRadius: 16))
            .padding(.top, 24)

            VStack(alignment: .leading, spacing: 6) {
                bullet("대금과 수익권이 한 거래 안에서 함께 이동해요. 하나라도 실패하면 둘 다 취소돼요.")
                bullet("보유 승인과 1인당 한도는 체인에서 다시 확인해요. 그사이 가격이 오르면 거래는 실행되지 않아요.")
                bullet("이번 기간 배당은 거래 후 보유한 날부터 쌓여요.")
            }
            .padding(.top, 16)

            Spacer()

            if submitting, let flight = store.tx {
                TxProgressView(flight: flight)
                    .padding(.bottom, 10)
                    .transition(.opacity)
            }
            Button {
                submit()
            } label: {
                ZStack {
                    Text("\(Fmt.won(cost)) 매수하기").opacity(submitting ? 0 : 1)
                    if submitting { Text("솔라나에 보내는 중") }
                }
            }
            .buttonStyle(FillButtonStyle(color: Palette.up))
            .disabled(submitting)
            .accessibilityIdentifier("order-confirm")
        }
        .padding(.horizontal, 20)
        .padding(.bottom, 12)
    }

    private func bullet(_ text: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text("·")
            Text(text).fixedSize(horizontal: false, vertical: true)
        }
        .font(.system(size: 13))
        .foregroundStyle(Palette.sub)
        .lineSpacing(2)
    }

    private func submit() {
        guard let listing else { return }
        submitting = true
        bought = (units, listing.price, listing.sellerLabel)
        Task {
            let result = await store.request("buy", [
                "assetId": asset.id, "seller": listing.seller, "units": units, "maxPrice": listing.price,
            ])
            submitting = false
            withAnimation(.snappy) { step = .done(result) }
        }
    }

    // MARK: Done

    private func doneStep(_ result: ActionResult) -> some View {
        VStack(spacing: 0) {
            Spacer()
            Image(systemName: result.ok ? "checkmark.circle.fill" : "xmark.circle.fill")
                .font(.system(size: 72))
                .foregroundStyle(result.ok ? Palette.up : Palette.bad)
                .symbolEffect(.bounce, value: bounce)
                .onAppear { bounce.toggle() }
            Text(result.ok ? "매수가 체결됐어요" : "매수가 거부됐어요")
                .font(.system(size: 24, weight: .bold))
                .foregroundStyle(Palette.ink)
                .padding(.top, 20)
            Text(result.ok
                 ? "\(live.name)\n\(Fmt.units(bought?.units ?? units)) · 1좌 \(Fmt.won(bought?.price ?? price)) · \(bought?.sellerLabel ?? "")"
                 : (result.error ?? "처리하지 못했어요"))
                .font(.system(size: 16))
                .foregroundStyle(Palette.sub)
                .multilineTextAlignment(.center)
                .lineSpacing(3)
                .padding(.top, 8)
                .padding(.horizontal, 24)
            Text(result.ok
                 ? "대금 \(Fmt.won((bought?.units ?? 0) * (bought?.price ?? 0)))과 수익권이 한 거래에서 함께 오갔어요."
                 : "대금도 수익권도 움직이지 않았어요.")
                .font(.system(size: 13))
                .foregroundStyle(Palette.dim)
                .multilineTextAlignment(.center)
                .padding(.top, 12)
                .padding(.horizontal, 24)
            if result.ok, let link = result.explorer.flatMap(URL.init(string:)) {
                Link(destination: link) {
                    HStack(spacing: 4) {
                        Text("솔라나 기록 보기")
                        Image(systemName: "arrow.up.right").font(.system(size: 11, weight: .semibold))
                    }
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(Palette.brand)
                }
                .padding(.top, 14)
            }
            if result.ok, let seconds = store.lastTxSeconds {
                Text("솔라나 확정까지 \(seconds)초")
                    .font(.system(size: 12.5, weight: .medium))
                    .monospacedDigit()
                    .foregroundStyle(Palette.dim)
                    .padding(.top, 6)
            }
            Spacer()
            Spacer()
            Button(result.ok ? "확인" : "닫기") { dismiss() }
                .buttonStyle(FillButtonStyle(color: result.ok ? Palette.up : Palette.ink, foreground: result.ok ? .white : Palette.surface))
                .accessibilityIdentifier("order-done")
        }
        .padding(.horizontal, 20)
        .padding(.bottom, 12)
        .sensoryFeedback(result.ok ? .success : .error, trigger: result.ok)
    }
}

// MARK: Sell

struct SellSheet: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    var asset: Asset

    @State private var units = 0
    @State private var price = 0

    private var live: Asset { store.asset(asset.id) ?? asset }
    private var holding: Holding? { store.holding(asset.id) }
    private var available: Int { holding?.transferable ?? 0 }
    private var mine: String { store.state?.account.wallet ?? "" }
    /// Cheapest offer from someone else, as a reference for the price.
    private var bestAsk: Int? { live.listings.first { $0.seller != mine }?.price }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                VStack(spacing: 14) {
                    VStack(spacing: 6) {
                        Text("1좌 가격")
                            .font(.system(size: 14, weight: .medium))
                            .foregroundStyle(Palette.sub)
                        HStack(spacing: 18) {
                            stepButton("minus") { price = max(100, price - 100) }
                            VStack(spacing: 2) {
                                Text(Fmt.won(price))
                                    .font(.system(size: 28, weight: .bold))
                                    .monospacedDigit()
                                    .foregroundStyle(price > live.unitPrice ? Palette.up : price < live.unitPrice ? Palette.down : Palette.ink)
                                    .contentTransition(.numericText())
                                Text("발행가 대비 \(Fmt.change(price, from: live.unitPrice))\(bestAsk.map { " · 최저 매도 \(Fmt.won($0))" } ?? "")")
                                    .font(.system(size: 12))
                                    .monospacedDigit()
                                    .foregroundStyle(Palette.dim)
                            }
                            .frame(minWidth: 170)
                            stepButton("plus") { price += 100 }
                        }
                    }
                    Hairline()
                    VStack(spacing: 4) {
                        Text("몇 좌 팔까요?")
                            .font(.system(size: 14, weight: .medium))
                            .foregroundStyle(Palette.sub)
                        HStack(alignment: .firstTextBaseline, spacing: 4) {
                            Text(units > 0 ? Fmt.number(units) : "0")
                                .font(.system(size: 44, weight: .bold))
                                .monospacedDigit()
                                .foregroundStyle(units > 0 ? Palette.ink : Palette.dim.opacity(0.6))
                                .contentTransition(.numericText())
                            Text("좌")
                                .font(.system(size: 22, weight: .semibold))
                                .foregroundStyle(units > 0 ? Palette.ink : Palette.dim.opacity(0.6))
                        }
                        Text(units > available
                             ? "팔 수 있는 수량은 \(Fmt.units(available))예요"
                             : (units > 0 ? "받을 대금 \(Fmt.won(units * price))" : "팔 수 있는 수량 \(Fmt.units(available))"))
                            .font(.system(size: 14, weight: .medium))
                            .monospacedDigit()
                            .foregroundStyle(units > available ? Palette.bad : Palette.sub)
                    }
                }
                .padding(.top, 12)
                .frame(maxHeight: .infinity)

                VStack(spacing: 12) {
                    if (holding?.locked ?? 0) > 0 || (holding?.listed ?? 0) > 0 {
                        Text("처분제한 \(Fmt.units(holding?.locked ?? 0)) · 이미 매도 주문 \(Fmt.units(holding?.listed ?? 0))은 뺀 수량이에요.")
                            .font(.system(size: 12))
                            .foregroundStyle(Palette.warn)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    HStack(spacing: 8) {
                        quick("+10좌") { units = min(units + 10, 9_999_999) }
                        quick("+100좌") { units = min(units + 100, 9_999_999) }
                        quick("전부") { units = available }
                    }
                    Keypad { key in
                        withAnimation(.snappy(duration: 0.15)) {
                            switch key {
                            case "delete": units /= 10
                            case "00": units = min(units * 100, 9_999_999)
                            default: if let d = Int(key) { units = min(units * 10 + d, 9_999_999) }
                            }
                        }
                    }
                    if let flight = store.tx, store.isBusy {
                        TxProgressView(flight: flight)
                    }
                    AsyncButton {
                        if await store.act("list", ["assetId": asset.id, "units": units, "price": price]) { dismiss() }
                    } label: {
                        Text(units > 0 ? "\(Fmt.units(units)) 매도 주문" : "매도 주문")
                    }
                    .buttonStyle(FillButtonStyle(color: Palette.down))
                    .disabled(units <= 0 || units > available || price <= 0)
                    .accessibilityIdentifier("sell-submit")
                    Text("주문한 수량은 팔리거나 취소할 때까지 다른 곳으로 옮길 수 없어요. 대금은 체결과 같은 거래에서 들어와요.")
                        .font(.system(size: 12))
                        .foregroundStyle(Palette.dim)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.horizontal, 20)
                .padding(.bottom, 12)
            }
            .background(Palette.surface)
            .hostsTxProgress()
            .navigationTitle("매도 주문")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button {
                        dismiss()
                    } label: {
                        Image(systemName: "xmark")
                    }
                }
            }
            .onAppear {
                if price == 0 { price = live.unitPrice }
            }
        }
        .presentationDetents([.large])
    }

    private func stepButton(_ icon: String, _ action: @escaping () -> Void) -> some View {
        Button {
            withAnimation(.snappy(duration: 0.15)) { action() }
        } label: {
            Image(systemName: icon)
                .font(.system(size: 16, weight: .bold))
                .foregroundStyle(Palette.ink)
                .frame(width: 44, height: 44)
                .background(Palette.sunken, in: .circle)
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("sell-price-\(icon)")
    }

    private func quick(_ title: String, _ action: @escaping () -> Void) -> some View {
        Button {
            withAnimation(.snappy(duration: 0.15)) { action() }
        } label: {
            Text(title)
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(Palette.sub)
                .frame(maxWidth: .infinity, minHeight: 38)
                .background(Palette.sunken, in: .rect(cornerRadius: 10))
        }
        .buttonStyle(.plain)
    }
}
