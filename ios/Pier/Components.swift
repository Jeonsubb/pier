import Charts
import SwiftUI

struct StatusChip: View {
    var status: Int

    private var color: Color {
        switch status {
        case ReportStatus.verified: return Palette.good
        case ReportStatus.flagged: return Palette.warn
        case ReportStatus.rejected: return Palette.bad
        case ReportStatus.settled: return Palette.mint
        default: return Palette.dim
        }
    }

    var body: some View {
        Text(Fmt.status(status))
            .font(.caption.weight(.semibold))
            .foregroundStyle(color)
            .padding(.horizontal, 9)
            .padding(.vertical, 3)
            .background(color.opacity(0.16), in: .capsule)
    }
}

struct TypeTag: View {
    var text: String

    var body: some View {
        Text(text)
            .font(.caption.weight(.semibold))
            .foregroundStyle(Palette.mint)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(Palette.mint.opacity(0.15), in: .rect(cornerRadius: 7))
    }
}

/// The four steps every period goes through: reported, checked, settled, paid out.
struct StepsView: View {
    var report: Report

    private struct Step {
        var label: String
        var state: StepState
    }
    private enum StepState { case done, next, todo, stop }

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
        case .done: return Palette.mint
        case .next: return .white
        case .stop: return Palette.warn
        case .todo: return Palette.faint
        }
    }

    var body: some View {
        HStack(spacing: 0) {
            ForEach(Array(steps.enumerated()), id: \.offset) { _, step in
                VStack(alignment: .leading, spacing: 5) {
                    ZStack(alignment: .leading) {
                        Capsule()
                            .fill(step.state == .done ? Palette.mint : Palette.hairline)
                            .frame(height: 2)
                        Circle()
                            .fill(step.state == .next ? Color.clear : color(step.state))
                            .stroke(color(step.state), lineWidth: step.state == .next ? 2 : 0)
                            .frame(width: 8, height: 8)
                    }
                    Text(step.label)
                        .font(.caption2.weight(step.state == .stop ? .semibold : .regular))
                        .foregroundStyle(step.state == .todo ? Palette.faint : color(step.state).opacity(step.state == .done ? 0.8 : 1))
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }
}

/// Reported performance per period as bars, with the verifier's reference as a tick.
struct ReportChart: View {
    var asset: Asset

    private var points: [Report] { Array(asset.reports.suffix(24)) }

    private func color(_ status: Int) -> Color {
        switch status {
        case ReportStatus.settled: return Palette.mint
        case ReportStatus.verified: return Palette.mint.opacity(0.6)
        case ReportStatus.flagged: return Palette.warn
        case ReportStatus.rejected: return Palette.bad
        default: return Palette.faint
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Chart(points) { report in
                BarMark(
                    x: .value("기간", "\(report.index)"),
                    y: .value("보고값", report.metric)
                )
                .foregroundStyle(color(report.status))
                .cornerRadius(2)
                if report.reference > 0 {
                    PointMark(
                        x: .value("기간", "\(report.index)"),
                        y: .value("기준값", report.reference)
                    )
                    .symbol {
                        Capsule()
                            .fill(.white)
                            .frame(width: 11, height: 2)
                    }
                }
            }
            .chartXAxis(.hidden)
            .chartYAxis(.hidden)
            .frame(height: 110)
            HStack {
                if let first = points.first, let last = points.last {
                    Text(Fmt.period(first.start, first.end))
                    Spacer()
                    Text(Fmt.period(last.start, last.end))
                }
            }
            .font(.caption2)
            .foregroundStyle(Palette.faint)
            Text("막대는 보고된 실적, 흰 선은 검증기관이 독립 자료로 계산한 기준값")
                .font(.caption2)
                .foregroundStyle(Palette.dim)
        }
    }
}

struct ActivityRow: View {
    var item: Activity
    var showAmount = false

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    if !showAmount {
                        Text(item.actor)
                            .font(.caption2.weight(.semibold))
                            .padding(.horizontal, 7)
                            .padding(.vertical, 2)
                            .background(Palette.hairline, in: .rect(cornerRadius: 6))
                    }
                    Text(item.text)
                        .font(.subheadline)
                        .fixedSize(horizontal: false, vertical: true)
                }
                HStack(spacing: 8) {
                    Text(Fmt.clock(item.time))
                    if let url = URL(string: item.explorer) {
                        Link("기록", destination: url)
                    }
                }
                .font(.caption2)
                .foregroundStyle(Palette.dim)
            }
            Spacer(minLength: 0)
            if showAmount, let amount = item.amount {
                Text("\(amount >= 0 ? "+" : "−")\(Fmt.won(abs(amount)))")
                    .font(.subheadline.weight(.semibold))
                    .monospacedDigit()
                    .foregroundStyle(amount >= 0 ? Palette.up : Palette.mint)
            }
        }
        .padding(.vertical, 6)
    }
}

/// Banner for the outcome of an action. Floats above everything on a pane of glass.
struct NoticeBanner: View {
    var notice: Notice

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: notice.isError ? "xmark.octagon.fill" : notice.isWarning ? "exclamationmark.triangle.fill" : "checkmark.circle.fill")
                .foregroundStyle(notice.isError ? Palette.bad : notice.isWarning ? Palette.warn : Palette.good)
            Text(notice.text)
                .font(.subheadline.weight(.medium))
                .fixedSize(horizontal: false, vertical: true)
            if let link = notice.link {
                Spacer(minLength: 4)
                Link("기록", destination: link)
                    .font(.footnote.weight(.semibold))
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .glassEffect(
            .regular.tint(notice.isError ? Palette.bad.opacity(0.35) : notice.isWarning ? Palette.warn.opacity(0.28) : Palette.teal.opacity(0.35)),
            in: .rect(cornerRadius: 24)
        )
        .padding(.horizontal, 16)
    }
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
