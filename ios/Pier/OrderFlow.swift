import SwiftUI

/// Subscribing, the way a broker app takes an order:
/// enter a quantity on a keypad, confirm, then see the result.
///
/// A subscription is not a purchase yet. The money waits in escrow until the
/// offering closes; then units are allocated (pro rata if oversubscribed) and
/// whatever was not used is refunded.
struct OrderFlow: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    var asset: Asset

    private enum Step {
        case quantity
        case confirm
        case done(ActionResult)
    }

    @State private var step: Step = .quantity
    @State private var units = 0
    @State private var submitting = false
    @State private var bounce = false

    private var live: Asset { store.asset(asset.id) ?? asset }
    private var portfolio: Portfolio? { store.state?.portfolio }
    /// Units this investor already asked for in this offering.
    private var requested: Int { store.subscription(asset.id)?.requested ?? 0 }
    private var cost: Int { units * live.unitPrice }

    /// Retail investors have a per-person limit on what they may subscribe.
    private var capLeft: Int? {
        guard let portfolio, portfolio.approved, !portfolio.professional, live.retailCapUnits > 0 else { return nil }
        return max(0, live.retailCapUnits - requested)
    }

    /// Subscriptions may go past the units on offer; allocation sorts that out at the close.
    private var maxUnits: Int {
        var limit = (portfolio?.balance ?? 0) / max(1, live.unitPrice)
        if let capLeft { limit = min(limit, capLeft) }
        return max(0, limit)
    }

    /// Why the order cannot go ahead as entered, if it cannot.
    private var problem: String? {
        guard units > 0 else { return nil }
        if let capLeft, units > capLeft {
            return requested > 0
                ? "1인당 \(Fmt.units(live.retailCapUnits))까지예요 (이미 \(Fmt.units(requested)) 청약)"
                : "일반투자자는 1인당 \(Fmt.units(live.retailCapUnits))까지 청약할 수 있어요"
        }
        if cost > (portfolio?.balance ?? 0) { return "예치금이 부족해요" }
        return nil
    }

    /// What this order would get if the offering closed with the subscriptions so far.
    private var expectedAllocation: Int {
        let total = live.unitsRequested + units
        guard total > live.totalUnits, total > 0 else { return units }
        return units * live.totalUnits / total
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
                            Text(live.name)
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
            VStack(spacing: 8) {
                Text("몇 좌 청약할까요?")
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
                    HStack(spacing: 8) {
                        Text(problem)
                            .font(.system(size: 15, weight: .medium))
                            .foregroundStyle(Palette.bad)
                        if problem.hasPrefix("예치금") {
                            AsyncButton {
                                await store.act("faucet")
                            } label: {
                                Text("채우기")
                            }
                            .buttonStyle(PillButtonStyle(kind: .soft))
                        }
                    }
                } else {
                    Text(units > 0 ? Fmt.won(cost) : "1좌 \(Fmt.won(live.unitPrice))")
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
                    quick("+1,000좌") { units = min(units + 1_000, 9_999_999) }
                    quick("최대") { units = maxUnits }
                }

                if portfolio?.approved != true {
                    Text("보유 승인을 받지 않은 계좌예요. 청약하면 거부돼요.")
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
                .buttonStyle(FillButtonStyle())
                .disabled(units <= 0 || problem != nil)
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
                Text("\(Fmt.units(units))를\n청약할게요")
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
                InfoRow(label: "청약 수량", value: Fmt.units(units))
                InfoRow(label: "1좌 가격", value: Fmt.won(live.unitPrice))
                Hairline().padding(.vertical, 8)
                InfoRow(label: "청약금", value: Fmt.won(cost), bold: true)
                InfoRow(label: "청약 후 예치금", value: Fmt.won(max(0, (portfolio?.balance ?? 0) - cost)))
                InfoRow(label: "청약 마감", value: Fmt.deadline(live.offeringEnd))
                InfoRow(
                    label: "지금 마감되면",
                    value: expectedAllocation < units ? "약 \(Fmt.units(expectedAllocation)) 배정" : "전량 배정",
                    valueColor: expectedAllocation < units ? Palette.warn : Palette.ink
                )
            }
            .padding(16)
            .background(Palette.sunken, in: .rect(cornerRadius: 16))
            .padding(.top, 24)

            VStack(alignment: .leading, spacing: 6) {
                bullet("청약금은 마감 때까지 따로 보관돼요. 수익권은 마감 후 배정과 함께 발행됩니다.")
                bullet("청약이 모집 수량(\(Fmt.units(live.totalUnits)))을 넘으면 청약 수량에 비례해 나눠 배정하고, 남는 금액은 돌려드려요.")
                bullet("최소 모집 수량(\(Fmt.units(live.minUnits)))에 못 미치면 발행이 취소되고 청약금은 전액 환불돼요.")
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
                    Text("\(Fmt.won(cost)) 청약하기").opacity(submitting ? 0 : 1)
                    if submitting { Text("솔라나에 보내는 중") }
                }
            }
            .buttonStyle(FillButtonStyle())
            .disabled(submitting)
            .accessibilityIdentifier("order-confirm")
        }
        .padding(.horizontal, 20)
        .padding(.bottom, 12)
    }

    private func bullet(_ text: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text("·")
            Text(text)
                .fixedSize(horizontal: false, vertical: true)
        }
        .font(.system(size: 13))
        .foregroundStyle(Palette.sub)
        .lineSpacing(2)
    }

    private func submit() {
        submitting = true
        Task {
            let result = await store.request("subscribe", ["assetId": asset.id, "units": units])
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
                .foregroundStyle(result.ok ? Palette.brand : Palette.bad)
                .symbolEffect(.bounce, value: bounce)
                .onAppear { bounce.toggle() }
            Text(result.ok ? "청약이 접수됐어요" : "청약이 거부됐어요")
                .font(.system(size: 24, weight: .bold))
                .foregroundStyle(Palette.ink)
                .padding(.top, 20)
            Text(result.ok
                 ? "\(live.name)\n\(Fmt.units(units)) · \(Fmt.won(cost))"
                 : (result.error ?? "처리하지 못했어요"))
                .font(.system(size: 16))
                .foregroundStyle(Palette.sub)
                .multilineTextAlignment(.center)
                .lineSpacing(3)
                .padding(.top, 8)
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
                .padding(.top, 16)
            }
            if result.ok, let seconds = store.lastTxSeconds {
                Text("솔라나 확정까지 \(seconds)초")
                    .font(.system(size: 12.5, weight: .medium))
                    .monospacedDigit()
                    .foregroundStyle(Palette.dim)
                    .padding(.top, 6)
            }
            if result.ok {
                Text("청약금은 마감(\(Fmt.deadline(live.offeringEnd)))까지 보관되고, 마감 후 배정 결과가 나와요.")
                    .font(.system(size: 13))
                    .foregroundStyle(Palette.dim)
                    .multilineTextAlignment(.center)
                    .padding(.top, 12)
                    .padding(.horizontal, 24)
            }
            if !result.ok {
                Text("거부된 주문은 결제되지 않아요.")
                    .font(.system(size: 13))
                    .foregroundStyle(Palette.dim)
                    .padding(.top, 10)
            }
            Spacer()
            Spacer()
            Button(result.ok ? "확인" : "닫기") { dismiss() }
                .buttonStyle(FillButtonStyle(color: result.ok ? Palette.brand : Palette.ink, foreground: result.ok ? .white : Palette.surface))
                .accessibilityIdentifier("order-done")
        }
        .padding(.horizontal, 20)
        .padding(.bottom, 12)
        .sensoryFeedback(result.ok ? .success : .error, trigger: result.ok)
    }
}

/// Number pad for entering a quantity without the system keyboard.
struct Keypad: View {
    var onKey: (String) -> Void

    @State private var taps = 0
    private let keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "delete"]

    var body: some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 0), count: 3), spacing: 0) {
            ForEach(keys, id: \.self) { key in
                Button {
                    taps += 1
                    onKey(key)
                } label: {
                    Group {
                        if key == "delete" {
                            Image(systemName: "delete.left")
                                .font(.system(size: 22, weight: .medium))
                        } else {
                            Text(key)
                                .font(.system(size: 26, weight: .medium))
                        }
                    }
                    .foregroundStyle(Palette.ink)
                    .frame(maxWidth: .infinity, minHeight: 54)
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("key-\(key)")
            }
        }
        .sensoryFeedback(.selection, trigger: taps)
    }
}

// MARK: Transfer

struct TransferSheet: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    var asset: Asset
    var held: Int
    /// Units under a disposal restriction; they stay where they are.
    var locked: Int = 0
    @State private var to = ""
    @State private var units = 10

    private var available: Int { max(0, held - locked) }

    var body: some View {
        let others = (store.state?.accounts ?? []).filter { $0.id != store.accountId }
        let target = others.contains { $0.id == to } ? to : (others.first?.id ?? "")
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("받는 계좌")
                            .font(.system(size: 14, weight: .medium))
                            .foregroundStyle(Palette.sub)
                        VStack(spacing: 0) {
                            ForEach(others) { account in
                                Button {
                                    to = account.id
                                } label: {
                                    HStack {
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text(account.label)
                                                .font(.system(size: 16, weight: .semibold))
                                                .foregroundStyle(Palette.ink)
                                            Text("\(account.status) · \(account.shortWallet)")
                                                .font(Typo.caption)
                                                .foregroundStyle(account.approved == true ? Palette.dim : Palette.warn)
                                        }
                                        Spacer()
                                        Image(systemName: target == account.id ? "checkmark.circle.fill" : "circle")
                                            .font(.system(size: 20))
                                            .foregroundStyle(target == account.id ? Palette.brand : Palette.line)
                                    }
                                    .padding(.horizontal, 14)
                                    .padding(.vertical, 12)
                                    .contentShape(.rect)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .background(Palette.sunken, in: .rect(cornerRadius: 16))
                    }

                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Text("수량")
                                .font(.system(size: 14, weight: .medium))
                                .foregroundStyle(Palette.sub)
                            Spacer()
                            Text(locked > 0 ? "이전 가능 \(Fmt.units(available)) · 처분제한 \(Fmt.units(locked))" : "보유 \(Fmt.units(held))")
                                .font(Typo.caption)
                                .monospacedDigit()
                                .foregroundStyle(locked > 0 ? Palette.warn : Palette.dim)
                        }
                        HStack {
                            Text(Fmt.units(units))
                                .font(.system(size: 22, weight: .bold))
                                .monospacedDigit()
                                .foregroundStyle(Palette.ink)
                                .contentTransition(.numericText())
                            Spacer()
                            Stepper("수량", value: $units, in: 1...max(1, available), step: 10)
                                .labelsHidden()
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .background(Palette.sunken, in: .rect(cornerRadius: 16))
                    }

                    AsyncButton {
                        if await store.act("transfer", ["assetId": asset.id, "to": target, "units": units]) { dismiss() }
                    } label: {
                        Text("이전하기")
                    }
                    .buttonStyle(FillButtonStyle())
                    .disabled(units <= 0 || units > available || target.isEmpty)

                    VStack(alignment: .leading, spacing: 10) {
                        Text("플랫폼을 거치지 않고 보내면 어떻게 되나요?")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(Palette.ink)
                        Text("수익권 토큰 계좌는 평소에 동결돼 있어요. 이전은 플랫폼이 양쪽의 보유 자격을 확인한 뒤에만 되고, 지갑에서 직접 보내는 전송은 토큰 프로그램이 거부합니다.")
                            .font(.system(size: 13))
                            .foregroundStyle(Palette.dim)
                            .lineSpacing(2)
                        AsyncButton {
                            await store.act("direct-transfer", ["assetId": asset.id, "to": target, "units": units])
                        } label: {
                            Text("직접 보내 보기")
                        }
                        .buttonStyle(PillButtonStyle(kind: .soft))
                        .disabled(units <= 0 || units > held || target.isEmpty)
                    }
                    .padding(16)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Palette.sunken, in: .rect(cornerRadius: 16))
                }
                .padding(20)
            }
            .background(Palette.surface)
            .navigationTitle("수익권 이전")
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
        }
    }
}
