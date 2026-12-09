import SwiftUI

// MARK: Product imagery

enum ProductPhoto {
    /// Reference photos bundled with the app, chosen by asset type.
    static func name(for asset: Asset) -> String {
        switch asset.assetType {
        case 0: return asset.id % 2 == 0 ? "photo-solar" : "photo-solar-2"
        case 1: return "photo-ship"
        default: return "photo-solar-2"
        }
    }
}

/// Square thumbnail used in lists, the way a broker app shows a company logo.
struct Thumb: View {
    var asset: Asset
    var size: CGFloat = 44

    var body: some View {
        Image(ProductPhoto.name(for: asset))
            .resizable()
            .scaledToFill()
            .frame(width: size, height: size)
            .clipShape(.rect(cornerRadius: size * 0.28))
    }
}

/// Label over a photo. Dark and translucent, so it reads on a bright sky too.
struct PhotoLabel: View {
    var parts: [String]

    var body: some View {
        Text(parts.joined(separator: " · "))
            .font(.system(size: 12, weight: .semibold))
            .foregroundStyle(.white)
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
            .background(.black.opacity(0.46), in: .capsule)
    }
}

// MARK: Small pieces

struct Chip: View {
    enum Tone { case neutral, brand, good, warn, bad }
    var text: String
    var tone: Tone = .neutral

    private var colors: (Color, Color) {
        switch tone {
        case .neutral: return (Palette.sub, Palette.sunken)
        case .brand: return (Palette.brand, Palette.brandSoft)
        case .good: return (Palette.good, Palette.goodSoft)
        case .warn: return (Palette.warn, Palette.warnSoft)
        case .bad: return (Palette.bad, Palette.badSoft)
        }
    }

    var body: some View {
        Text(text)
            .font(.system(size: 12, weight: .semibold))
            .foregroundStyle(colors.0)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(colors.1, in: .rect(cornerRadius: 6))
    }
}

/// Issuance stage of a product: 심사 대기, 청약 중 · D-7, 마감·배정 대기, 운용 중, 발행 취소.
struct StageChip: View {
    var asset: Asset
    var withTime = true

    var body: some View {
        let stage = asset.stage
        Chip(text: text(stage), tone: tone(stage))
    }

    private func text(_ stage: AssetStage) -> String {
        if stage == .offering && withTime { return "청약 중 · \(Fmt.timeLeft(asset.offeringEnd))" }
        return Fmt.stage(stage)
    }

    private func tone(_ stage: AssetStage) -> Chip.Tone {
        switch stage {
        case .review, .upcoming: return .neutral
        case .offering: return .brand
        case .closing: return .warn
        case .operating: return .good
        case .cancelled: return .bad
        case .redeemed: return .neutral
        }
    }
}

/// How much of an offering has been subscribed, with a tick at the minimum.
/// Past 100% the bar stays full; the label switches to the competition ratio.
struct SubscriptionBar: View {
    var asset: Asset
    var height: CGFloat = 6

    var body: some View {
        GeometryReader { proxy in
            let width = proxy.size.width
            let filled = min(1, max(0, asset.subscriptionRatio))
            ZStack(alignment: .leading) {
                Capsule().fill(Palette.sunken)
                Capsule()
                    .fill(asset.unitsRequested >= asset.minUnits ? Palette.brand : Palette.brand.opacity(0.55))
                    .frame(width: filled > 0 ? max(height, width * filled) : 0)
                if asset.minRatio > 0 && asset.minRatio < 1 {
                    Rectangle()
                        .fill(Palette.ink.opacity(0.55))
                        .frame(width: 2, height: height + 6)
                        .offset(x: width * asset.minRatio - 1)
                }
            }
        }
        .frame(height: height + 6)
    }
}

struct StatusChip: View {
    var status: Int

    var body: some View {
        Chip(text: Fmt.status(status), tone: tone)
    }

    private var tone: Chip.Tone {
        switch status {
        case ReportStatus.verified: return .good
        case ReportStatus.flagged: return .warn
        case ReportStatus.rejected: return .bad
        case ReportStatus.settled: return .brand
        default: return .neutral
        }
    }
}

struct ProgressBar: View {
    var value: Double
    var height: CGFloat = 6

    var body: some View {
        GeometryReader { proxy in
            ZStack(alignment: .leading) {
                Capsule().fill(Palette.sunken)
                Capsule()
                    .fill(Palette.brand)
                    .frame(width: max(height, proxy.size.width * min(1, max(0, value))))
            }
        }
        .frame(height: height)
    }
}

/// Label on the left, value on the right.
struct InfoRow: View {
    var label: String
    var value: String
    var valueColor: Color = Palette.ink
    var bold = false

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(label)
                .font(.system(size: 15))
                .foregroundStyle(Palette.dim)
            Spacer(minLength: 12)
            Text(value)
                .font(.system(size: 15, weight: bold ? .semibold : .regular))
                .monospacedDigit()
                .multilineTextAlignment(.trailing)
                .foregroundStyle(valueColor)
        }
        .padding(.vertical, 7)
    }
}

struct Hairline: View {
    var body: some View {
        Rectangle()
            .fill(Palette.line)
            .frame(height: 1)
    }
}

/// Number in a tile: caption above, figure below.
struct StatTile: View {
    var label: String
    var value: String
    var valueColor: Color = Palette.ink

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label)
                .font(Typo.caption)
                .foregroundStyle(Palette.dim)
            Text(value)
                .font(.system(size: 16, weight: .semibold))
                .monospacedDigit()
                .foregroundStyle(valueColor)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
                .contentTransition(.numericText())
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Palette.sunken, in: .rect(cornerRadius: 14))
    }
}

/// Gain line under an amount: "+77,495원 (0.5%)" in the gain color.
struct GainText: View {
    var amount: Int
    var ratio: Double?
    var size: CGFloat = 13

    var body: some View {
        Text(text)
            .font(.system(size: size, weight: .medium))
            .monospacedDigit()
            .foregroundStyle(amount > 0 ? Palette.up : Palette.dim)
            .contentTransition(.numericText())
    }

    private var text: String {
        guard amount > 0 else { return "배당 전" }
        if let ratio { return "+\(Fmt.won(amount)) (\(Fmt.pct(ratio)))" }
        return "+\(Fmt.won(amount))"
    }
}

/// The four steps every period goes through: reported, checked, settled, paid out.
struct StepsView: View {
    var report: Report

    private enum StepState { case done, next, todo, stop }
    private struct Step {
        var label: String
        var state: StepState
    }

    private var steps: [Step] {
        let s = report.status
        let checked = s == ReportStatus.verified || s == ReportStatus.settled
        let stopped = s == ReportStatus.flagged || s == ReportStatus.rejected
        let settled = s == ReportStatus.settled
        return [
            Step(label: "제출", state: .done),
            Step(label: stopped ? (s == ReportStatus.rejected ? "반려" : "보류") : "대조",
                 state: checked ? .done : stopped ? .stop : .next),
            Step(label: "정산", state: settled ? .done : checked ? .next : .todo),
            Step(label: "배당", state: settled ? .done : .todo),
        ]
    }

    private func color(_ state: StepState) -> Color {
        switch state {
        case .done, .next: return Palette.brand
        case .stop: return Palette.warn
        case .todo: return Palette.line
        }
    }

    var body: some View {
        HStack(spacing: 0) {
            ForEach(Array(steps.enumerated()), id: \.offset) { _, step in
                VStack(alignment: .leading, spacing: 5) {
                    ZStack(alignment: .leading) {
                        Capsule()
                            .fill(step.state == .done ? Palette.brand : Palette.line)
                            .frame(height: 2)
                        Circle()
                            .fill(step.state == .next ? Palette.surface : color(step.state))
                            .stroke(color(step.state), lineWidth: step.state == .next ? 2 : 0)
                            .frame(width: 8, height: 8)
                    }
                    Text(step.label)
                        .font(.system(size: 11.5, weight: step.state == .stop ? .semibold : .regular))
                        .foregroundStyle(step.state == .todo ? Palette.dim : step.state == .stop ? Palette.warn : Palette.sub)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }
}

// MARK: Activity

enum ActivityStyle {
    static func icon(_ item: Activity) -> (String, Color, Color) {
        switch item.kind ?? "" {
        case "SubmitReport": return ("doc.text.fill", Palette.sub, Palette.sunken)
        case "VerifyReport":
            return item.text.contains("보류")
                ? ("exclamationmark.triangle.fill", Palette.warn, Palette.warnSoft)
                : ("checkmark.seal.fill", Palette.good, Palette.goodSoft)
        case "ResolveReport":
            return item.text.contains("반려")
                ? ("xmark.seal.fill", Palette.bad, Palette.badSoft)
                : ("checkmark.seal.fill", Palette.good, Palette.goodSoft)
        case "SettleReport": return ("wonsign.circle.fill", Palette.brand, Palette.brandSoft)
        case "Claim": return ("wonsign.circle.fill", Palette.up, Palette.badSoft)
        case "Subscribe": return ("plus.circle.fill", Palette.brand, Palette.brandSoft)
        case "ApproveIssuance": return ("checkmark.shield.fill", Palette.brand, Palette.brandSoft)
        case "FinalizeOffering":
            return item.text.contains("취소")
                ? ("xmark.circle.fill", Palette.bad, Palette.badSoft)
                : ("flag.checkered", Palette.good, Palette.goodSoft)
        case "SettleSubscription":
            return item.text.contains("배정")
                ? ("square.stack.3d.up.fill", Palette.brand, Palette.brandSoft)
                : ("arrow.uturn.backward.circle.fill", Palette.sub, Palette.sunken)
        case "AttestSupply": return ("equal.circle.fill", Palette.good, Palette.goodSoft)
        case "SetRestriction": return ("lock.fill", Palette.warn, Palette.warnSoft)
        case "TransferUnits": return ("arrow.left.arrow.right.circle.fill", Palette.sub, Palette.sunken)
        case "ForceTransfer": return ("exclamationmark.arrow.circlepath", Palette.warn, Palette.warnSoft)
        case "SetInvestor": return ("person.crop.circle.badge.checkmark", Palette.sub, Palette.sunken)
        case "CreateAsset": return ("building.2.fill", Palette.brand, Palette.brandSoft)
        case "ListUnits": return ("tag.fill", Palette.down, Palette.downSoft)
        case "CancelListing": return ("tag.slash.fill", Palette.sub, Palette.sunken)
        case "BuyListing": return ("arrow.left.arrow.right.circle.fill", Palette.up, Palette.badSoft)
        case "RedeemAsset": return ("flag.checkered.circle.fill", Palette.brand, Palette.brandSoft)
        case "RetireUnits": return ("flame.fill", Palette.sub, Palette.sunken)
        case "InitReserve": return ("lock.shield.fill", Palette.brand, Palette.brandSoft)
        case "SlashReserve": return ("arrow.uturn.right.circle.fill", Palette.bad, Palette.badSoft)
        case "ReleaseReserve": return ("lock.open.fill", Palette.sub, Palette.sunken)
        default: return ("circle.fill", Palette.dim, Palette.sunken)
        }
    }
}

struct ActivityRow: View {
    @EnvironmentObject private var store: Store
    var item: Activity
    /// In a personal history the amount matters more than who acted.
    var personal = false

    /// Report events only name the period, so say which product they are about.
    private var productName: String? {
        guard let kind = item.kind, kind.hasSuffix("Report"), let address = item.assetAddress else { return nil }
        return store.state?.assets.first { $0.address == address }?.name
    }

    var body: some View {
        let style = ActivityStyle.icon(item)
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: style.0)
                .font(.system(size: 17))
                .foregroundStyle(style.1)
                .frame(width: 38, height: 38)
                .background(style.2, in: .circle)
            VStack(alignment: .leading, spacing: 3) {
                Text(item.text)
                    .font(.system(size: 15, weight: .medium))
                    .foregroundStyle(Palette.ink)
                    .fixedSize(horizontal: false, vertical: true)
                if let productName {
                    Text(productName)
                        .font(Typo.caption)
                        .foregroundStyle(Palette.sub)
                        .lineLimit(1)
                }
                HStack(spacing: 6) {
                    if !personal {
                        Text(item.actor)
                    }
                    Text(Fmt.clock(item.time))
                    if let url = URL(string: item.explorer) {
                        Link("기록", destination: url)
                            .foregroundStyle(Palette.brand)
                    }
                }
                .font(Typo.caption)
                .foregroundStyle(Palette.dim)
            }
            Spacer(minLength: 0)
            if personal, let amount = item.amount {
                Text("\(amount >= 0 ? "+" : "-")\(Fmt.won(abs(amount)))")
                    .font(.system(size: 15, weight: .semibold))
                    .monospacedDigit()
                    .foregroundStyle(amount >= 0 ? Palette.up : Palette.ink)
            }
        }
        .padding(.vertical, 10)
        // One element per record, so VoiceOver reads it in one go.
        .accessibilityElement(children: .combine)
    }
}

// MARK: Notice and async button

/// Result of an action, floating above the content on glass.
struct NoticeBanner: View {
    var notice: Notice

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: notice.isError ? "xmark.octagon.fill" : notice.isWarning ? "exclamationmark.triangle.fill" : "checkmark.circle.fill")
                .foregroundStyle(notice.isError ? Palette.bad : notice.isWarning ? Palette.warn : Palette.good)
            VStack(alignment: .leading, spacing: 2) {
                Text(notice.text)
                    .font(.system(size: 15, weight: .medium))
                    .foregroundStyle(Palette.ink)
                    .fixedSize(horizontal: false, vertical: true)
                if let seconds = notice.seconds {
                    Text("솔라나 확정 \(seconds)초")
                        .font(.system(size: 12, weight: .medium))
                        .monospacedDigit()
                        .foregroundStyle(Palette.dim)
                }
            }
            if let link = notice.link {
                Spacer(minLength: 4)
                Link("기록", destination: link)
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(Palette.brand)
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 13)
        .glassEffect(.regular, in: .rect(cornerRadius: 22))
        .padding(.horizontal, 16)
    }
}

/// Signing, sending and confirming a transaction, with a running clock while it is on its way.
struct TxProgressView: View {
    var flight: TxFlight
    /// Floating above the content on glass, or sitting inside a sheet.
    var floating = false

    private var stage: Int {
        switch flight.phase {
        case .signing: return 0
        case .sending: return 1
        case .confirmed, .failed: return 2
        }
    }

    var body: some View {
        TimelineView(.periodic(from: flight.started, by: 1)) { context in
            let elapsed = max(0, Int(context.date.timeIntervalSince(flight.started)))
            HStack(spacing: 6) {
                step(0, "서명")
                connector(stage >= 1)
                step(1, flight.phase == .sending ? "전송 중 \(elapsed)초" : "전송")
                connector(stage >= 2)
                step(2, finalLabel)
                if flight.phase == .confirmed, let link = flight.link {
                    Spacer(minLength: 4)
                    Link("기록", destination: link)
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(Palette.brand)
                }
            }
            .font(.system(size: 13, weight: .semibold))
            .monospacedDigit()
            .padding(.horizontal, 14)
            .padding(.vertical, 11)
            .frame(maxWidth: floating ? nil : .infinity, alignment: .leading)
            .background {
                if floating {
                    Color.clear.glassEffect(.regular, in: .capsule)
                } else {
                    RoundedRectangle(cornerRadius: 14).fill(Palette.sunken)
                }
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("tx-progress")
    }

    private var finalLabel: String {
        switch flight.phase {
        case .confirmed: return "확정 \(flight.seconds ?? 0)초"
        case .failed: return "거부됨"
        default: return "확정"
        }
    }

    private func step(_ index: Int, _ text: String) -> some View {
        let done = index < stage || (index == 2 && flight.phase == .confirmed)
        let current = index == stage && !done
        let failed = index == 2 && flight.phase == .failed
        let tint = failed ? Palette.bad : done ? Palette.good : current ? Palette.brand : Palette.dim
        return HStack(spacing: 5) {
            Circle()
                .fill(done || current || failed ? tint : Palette.line)
                .frame(width: 7, height: 7)
            Text(text)
                .foregroundStyle(done || current || failed ? tint : Palette.dim)
                .contentTransition(.numericText())
        }
    }

    private func connector(_ done: Bool) -> some View {
        Capsule()
            .fill(done ? Palette.good.opacity(0.6) : Palette.line)
            .frame(width: 14, height: 2)
    }
}

/// Puts the in-flight transaction inside a sheet, and keeps the floating copy hidden meanwhile.
struct InlineTxProgress: ViewModifier {
    @EnvironmentObject private var store: Store

    func body(content: Content) -> some View {
        content
            .onAppear { store.inlineTxHosts += 1 }
            .onDisappear { store.inlineTxHosts = max(0, store.inlineTxHosts - 1) }
    }
}

extension View {
    func hostsTxProgress() -> some View { modifier(InlineTxProgress()) }
}

/// Button that shows progress while its async action runs.
struct AsyncButton<Label: View>: View {
    var action: () async -> Void
    @ViewBuilder var label: () -> Label
    @State private var running = false

    var body: some View {
        Button {
            guard !running else { return }
            running = true
            Task {
                await action()
                running = false
            }
        } label: {
            ZStack {
                label().opacity(running ? 0 : 1)
                if running { ProgressView().controlSize(.small) }
            }
        }
        .disabled(running)
    }
}

/// Shown while the first load is in flight, or when the server cannot be reached.
struct LoadingOrError: View {
    @EnvironmentObject private var store: Store

    var body: some View {
        Group {
            if let error = store.connectionError {
                ContentUnavailableView {
                    Label("연결하지 못했어요", systemImage: "wifi.slash")
                } description: {
                    Text(error)
                } actions: {
                    Button("다시 시도") { Task { await store.refresh() } }
                        .buttonStyle(PillButtonStyle(kind: .brand))
                }
            } else {
                ProgressView()
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Palette.canvas)
    }
}
