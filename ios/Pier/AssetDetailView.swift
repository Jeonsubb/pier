import Charts
import SwiftUI

enum DetailSection: String, CaseIterable, Identifiable, Hashable {
    case performance = "실적"
    case payouts = "배당"
    case verification = "검증"
    case info = "정보"
    var id: String { rawValue }
}

struct AssetDetailView: View {
    @EnvironmentObject private var store: Store
    var assetId: Int
    var initialSection: DetailSection = .performance

    @State private var section: DetailSection = .performance
    @State private var didApplyInitial = false
    @State private var showingOrder = false
    @State private var showingTransfer = false
    @State private var selectedReport: Report?

    var body: some View {
        Group {
            if let asset = store.asset(assetId) {
                let holding = store.holding(assetId)
                ScrollView {
                    VStack(spacing: 0) {
                        hero(asset)
                        VStack(alignment: .leading, spacing: 12) {
                            summary(asset, held: holding?.units ?? 0)
                            LazyVStack(alignment: .leading, spacing: 12, pinnedViews: [.sectionHeaders]) {
                                Section {
                                    switch section {
                                    case .performance: PerformanceSection(asset: asset)
                                    case .payouts: PayoutSection(asset: asset, holding: holding)
                                    case .verification: VerificationSection(asset: asset) { selectedReport = $0 }
                                    case .info: InfoSection(asset: asset)
                                    }
                                } header: {
                                    SectionTabs(selection: $section)
                                }
                            }
                        }
                        .padding(.horizontal, 16)
                        .padding(.top, 12)
                        .padding(.bottom, 24)
                    }
                }
                .background(Palette.canvas)
                .ignoresSafeArea(edges: .top)
                .safeAreaInset(edge: .bottom) {
                    orderBar(asset, held: holding?.units ?? 0)
                }
                .sheet(isPresented: $showingOrder) {
                    OrderFlow(asset: asset)
                }
                .sheet(isPresented: $showingTransfer) {
                    TransferSheet(asset: asset, held: holding?.units ?? 0)
                        .presentationDetents([.large])
                }
                .sheet(item: $selectedReport) { report in
                    ReportSheet(asset: asset, reportIndex: report.index)
                        .presentationDetents([.medium, .large])
                }
            } else {
                LoadingOrError()
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .toolbarVisibility(.hidden, for: .tabBar)
        .onAppear {
            if !didApplyInitial {
                section = initialSection
                didApplyInitial = true
            }
        }
    }

    // MARK: Top

    private func hero(_ asset: Asset) -> some View {
        Image(ProductPhoto.name(for: asset))
            .resizable()
            .scaledToFill()
            .frame(height: 280)
            .frame(maxWidth: .infinity)
            .clipped()
            .overlay(alignment: .bottom) {
                LinearGradient(colors: [.clear, .black.opacity(0.45)], startPoint: .top, endPoint: .bottom)
                    .frame(height: 90)
            }
            .overlay(alignment: .bottomLeading) {
                PhotoLabel(parts: [Fmt.assetType(asset.assetType), asset.open ? "청약 중" : "모집 마감"])
                    .padding(14)
            }
            .overlay(alignment: .bottomTrailing) {
                Text("참고 사진")
                    .font(.system(size: 11))
                    .foregroundStyle(.white.opacity(0.85))
                    .padding(14)
            }
    }

    private func summary(_ asset: Asset, held: Int) -> some View {
        Card {
            Text(asset.name)
                .font(.system(size: 22, weight: .bold))
                .foregroundStyle(Palette.ink)
            Text(asset.location)
                .font(.system(size: 14))
                .foregroundStyle(Palette.dim)
                .padding(.top, 3)

            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(Fmt.yield(asset))
                    .font(Typo.amount(34))
                    .tracking(-0.6)
                    .monospacedDigit()
                    .foregroundStyle(asset.annualYield == nil ? Palette.dim : Palette.up)
                    .contentTransition(.numericText())
                Text("연 환산 배당수익률")
                    .font(.system(size: 14))
                    .foregroundStyle(Palette.sub)
            }
            .padding(.top, 14)
            Text(asset.annualYield == nil
                 ? "정산된 기간이 3건을 넘으면 표시돼요"
                 : "최근 \(Int(asset.yieldDays.rounded()))일 동안 정산된 실적 기준이며 앞으로의 수익을 보장하지 않아요")
                .font(Typo.caption)
                .foregroundStyle(Palette.dim)
                .padding(.top, 3)

            let columns = [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)]
            LazyVGrid(columns: columns, spacing: 8) {
                StatTile(label: "1좌 가격", value: Fmt.won(asset.unitPrice))
                StatTile(label: "배당", value: Fmt.cycle(asset.assetType))
                StatTile(label: "모집 금액", value: Fmt.compactWon(asset.totalUnits * asset.unitPrice))
                StatTile(label: "내 보유", value: held > 0 ? Fmt.units(held) : "없음")
            }
            .padding(.top, 16)

            VStack(alignment: .leading, spacing: 7) {
                HStack {
                    Text("모집 현황")
                        .font(.system(size: 14, weight: .medium))
                        .foregroundStyle(Palette.sub)
                    Spacer()
                    Text("\(Int((asset.soldRatio * 100).rounded()))%")
                        .font(.system(size: 15, weight: .bold))
                        .monospacedDigit()
                        .foregroundStyle(Palette.brand)
                }
                ProgressBar(value: asset.soldRatio, height: 8)
                HStack {
                    Text("\(Fmt.number(asset.unitsSold)) / \(Fmt.units(asset.totalUnits))")
                    Spacer()
                    Text("\(Fmt.units(asset.remainingUnits)) 남음")
                }
                .font(Typo.caption)
                .monospacedDigit()
                .foregroundStyle(Palette.dim)
            }
            .padding(.top, 18)
        }
    }

    private func orderBar(_ asset: Asset, held: Int) -> some View {
        GlassEffectContainer(spacing: 10) {
            HStack(spacing: 10) {
                if held > 0 {
                    Button {
                        showingTransfer = true
                    } label: {
                        Text("이전")
                            .font(.system(size: 17, weight: .semibold))
                            .padding(.horizontal, 10)
                            .frame(height: 38)
                    }
                    .buttonStyle(.glass)
                }
                Button {
                    showingOrder = true
                } label: {
                    Text(asset.open ? "청약하기" : "모집 마감")
                        .font(.system(size: 17, weight: .semibold))
                        .frame(maxWidth: .infinity)
                        .frame(height: 38)
                }
                .buttonStyle(.glassProminent)
                .tint(Palette.brand)
                .disabled(!asset.open)
                .accessibilityIdentifier("order-open")
            }
        }
        .padding(.horizontal, 16)
        .padding(.bottom, 6)
    }
}

/// Text tabs with an underline, pinned under the navigation bar while scrolling.
private struct SectionTabs: View {
    @Binding var selection: DetailSection
    @Namespace private var underline

    var body: some View {
        HStack(spacing: 22) {
            ForEach(DetailSection.allCases) { item in
                Button {
                    withAnimation(.snappy(duration: 0.25)) { selection = item }
                } label: {
                    VStack(spacing: 8) {
                        Text(item.rawValue)
                            .font(.system(size: 16, weight: selection == item ? .bold : .medium))
                            .foregroundStyle(selection == item ? Palette.ink : Palette.dim)
                        ZStack {
                            Rectangle().fill(.clear).frame(height: 2)
                            if selection == item {
                                Rectangle()
                                    .fill(Palette.ink)
                                    .frame(height: 2)
                                    .matchedGeometryEffect(id: "underline", in: underline)
                            }
                        }
                    }
                    .fixedSize()
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("detail-tab-\(item.rawValue)")
            }
            Spacer()
        }
        .padding(.horizontal, 6)
        .padding(.top, 10)
        .background(Palette.canvas)
        .overlay(alignment: .bottom) { Hairline() }
    }
}

// MARK: Performance

private struct PerformanceSection: View {
    var asset: Asset

    private enum Span: String, CaseIterable, Identifiable {
        case short = "7건"
        case medium = "14건"
        case all = "전체"
        var id: String { rawValue }
        var count: Int? {
            switch self {
            case .short: return 7
            case .medium: return 14
            case .all: return nil
            }
        }
    }

    @State private var span: Span = .medium
    @State private var selectedKey: String?

    private var points: [Report] {
        guard let count = span.count else { return asset.reports }
        return Array(asset.reports.suffix(count))
    }

    private func color(_ status: Int) -> Color {
        switch status {
        case ReportStatus.settled: return Palette.brand
        case ReportStatus.verified: return Palette.brand.opacity(0.55)
        case ReportStatus.flagged: return Palette.warn
        case ReportStatus.rejected: return Palette.bad
        default: return Palette.dim.opacity(0.5)
        }
    }

    var body: some View {
        let selected = points.first { "\($0.index)" == selectedKey } ?? points.last
        Card {
            HStack {
                Text(selected.map { Fmt.period($0.start, $0.end) } ?? "실적")
                    .font(.system(size: 14))
                    .foregroundStyle(Palette.dim)
                Spacer()
                Picker("기간", selection: $span) {
                    ForEach(Span.allCases) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)
                .frame(width: 150)
            }
            Text(selected.map { Fmt.metric($0.metric, unit: asset.metricUnit) } ?? "제출된 실적이 없어요")
                .font(Typo.amount(26))
                .monospacedDigit()
                .foregroundStyle(Palette.ink)
                .contentTransition(.numericText())
                .padding(.top, 2)
            if let selected {
                HStack(spacing: 6) {
                    StatusChip(status: selected.status)
                    if selected.reference > 0 {
                        Text("기준 \(Fmt.metric(selected.reference, unit: asset.metricUnit)) · \(asset.wasCorrected(selected) ? "정정 전 편차" : "편차") \(Fmt.percent(bps: selected.deviationBps))")
                            .font(Typo.caption)
                            .monospacedDigit()
                            .foregroundStyle(selected.deviationBps > asset.toleranceBps ? Palette.warn : Palette.dim)
                            .lineLimit(1)
                    }
                }
                .padding(.top, 6)
            }

            Chart(points) { report in
                BarMark(
                    x: .value("기간", "\(report.index)"),
                    y: .value("보고값", report.metric)
                )
                .foregroundStyle(color(report.status))
                .cornerRadius(3)
                .opacity(selectedKey == nil || selectedKey == "\(report.index)" ? 1 : 0.45)
                if report.reference > 0 {
                    PointMark(
                        x: .value("기간", "\(report.index)"),
                        y: .value("기준값", report.reference)
                    )
                    .symbol {
                        Capsule()
                            .fill(Palette.ink)
                            .frame(width: 12, height: 2.5)
                    }
                }
            }
            .chartXAxis(.hidden)
            .chartYAxis {
                AxisMarks(position: .trailing, values: .automatic(desiredCount: 3)) { value in
                    AxisGridLine().foregroundStyle(Palette.line)
                    AxisValueLabel {
                        if let raw = value.as(Int.self) {
                            Text(axisLabel(raw))
                                .font(.system(size: 10))
                                .foregroundStyle(Palette.dim)
                        }
                    }
                }
            }
            .chartXSelection(value: $selectedKey)
            .frame(height: 170)
            .padding(.top, 16)

            HStack(spacing: 14) {
                legend(Palette.brand, "보고된 실적")
                HStack(spacing: 5) {
                    Capsule().fill(Palette.ink).frame(width: 12, height: 2.5)
                    Text("검증 기준값")
                }
                legend(Palette.warn, "확인 필요")
                Spacer()
            }
            .font(.system(size: 11.5))
            .foregroundStyle(Palette.dim)
            .padding(.top, 10)
        }

        let settled = asset.settledReports
        let corrected = asset.reports.filter { asset.wasCorrected($0) || $0.status == ReportStatus.flagged || $0.status == ReportStatus.rejected }.count
        Card {
            Text("검증 요약")
                .font(Typo.heading)
                .foregroundStyle(Palette.ink)
                .padding(.bottom, 8)
            InfoRow(label: "검증을 통과한 누적 \(Fmt.metricName(asset.metricUnit))", value: Fmt.metric(asset.totalMetricVerified, unit: asset.metricUnit), bold: true)
            InfoRow(label: "제출된 실적", value: "\(asset.reports.count)건")
            InfoRow(label: "정산 완료", value: "\(settled.count)건")
            InfoRow(label: "기준값과 달라 멈췄던 실적", value: "\(corrected)건", valueColor: corrected > 0 ? Palette.warn : Palette.ink)
            InfoRow(label: "허용 편차", value: Fmt.percent(bps: asset.toleranceBps))
        }
    }

    private func legend(_ color: Color, _ text: String) -> some View {
        HStack(spacing: 5) {
            RoundedRectangle(cornerRadius: 2).fill(color).frame(width: 9, height: 9)
            Text(text)
        }
    }

    private func axisLabel(_ raw: Int) -> String {
        switch asset.metricUnit {
        case 0: return "\(Fmt.number(raw / 1000)) kWh"
        case 1: return "\(Fmt.number(raw / 1000)) t"
        default: return Fmt.number(raw)
        }
    }
}

// MARK: Payouts

private struct PayoutSection: View {
    @EnvironmentObject private var store: Store
    var asset: Asset
    var holding: Holding?

    var body: some View {
        let settled = Array(asset.settledReports.suffix(20))
        let units = holding?.units ?? 0
        if let holding, holding.units > 0 || holding.earned > 0 {
            Card {
                HStack {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("받을 배당")
                            .font(Typo.caption)
                            .foregroundStyle(Palette.dim)
                        Text(Fmt.won(holding.claimable))
                            .font(Typo.amount(24))
                            .monospacedDigit()
                            .foregroundStyle(holding.claimable > 0 ? Palette.up : Palette.ink)
                            .contentTransition(.numericText())
                    }
                    Spacer()
                    AsyncButton {
                        await store.act("claim", ["assetId": asset.id])
                    } label: {
                        Text("받기")
                    }
                    .buttonStyle(PillButtonStyle(kind: .brand))
                    .disabled(holding.claimable <= 0)
                }
                Hairline().padding(.vertical, 12)
                InfoRow(label: "지금까지 받은 배당", value: Fmt.won(holding.claimed))
                InfoRow(label: "보유", value: Fmt.units(holding.units))
            }
        }

        Card {
            Text("1좌당 배당")
                .font(Typo.heading)
                .foregroundStyle(Palette.ink)
            if settled.isEmpty {
                Text("아직 정산된 기간이 없어요.")
                    .font(Typo.label)
                    .foregroundStyle(Palette.dim)
                    .padding(.top, 8)
            } else {
                Chart(settled) { report in
                    BarMark(
                        x: .value("기간", "\(report.index)"),
                        y: .value("1좌당", asset.perUnit(report))
                    )
                    .foregroundStyle(Palette.up.opacity(0.85))
                    .cornerRadius(3)
                }
                .chartXAxis(.hidden)
                .chartYAxis {
                    AxisMarks(position: .trailing, values: .automatic(desiredCount: 3)) { value in
                        AxisGridLine().foregroundStyle(Palette.line)
                        AxisValueLabel {
                            if let raw = value.as(Double.self) {
                                Text(String(format: "%.1f원", raw))
                                    .font(.system(size: 10))
                                    .foregroundStyle(Palette.dim)
                            }
                        }
                    }
                }
                .frame(height: 130)
                .padding(.top, 12)
            }
        }

        Card(padding: 16) {
            HStack {
                Text("배당 내역")
                    .font(Typo.heading)
                    .foregroundStyle(Palette.ink)
                Spacer()
                if units > 0 {
                    Text("내 배당은 현재 보유 기준")
                        .font(Typo.caption)
                        .foregroundStyle(Palette.dim)
                }
            }
            .padding(.horizontal, 4)
            .padding(.bottom, 4)
            ForEach(asset.settledReports.reversed()) { report in
                HStack(alignment: .firstTextBaseline) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(Fmt.period(report.start, report.end))
                            .font(.system(size: 15, weight: .medium))
                            .foregroundStyle(Palette.ink)
                        Text("투자자 몫 \(Fmt.won(report.investorAmount))")
                            .font(Typo.caption)
                            .monospacedDigit()
                            .foregroundStyle(Palette.dim)
                    }
                    Spacer()
                    VStack(alignment: .trailing, spacing: 2) {
                        Text(String(format: "1좌당 %.1f원", asset.perUnit(report)))
                            .font(.system(size: 15, weight: .semibold))
                            .monospacedDigit()
                            .foregroundStyle(Palette.ink)
                        if units > 0 {
                            Text("+\(Fmt.won(Int((asset.perUnit(report) * Double(units)).rounded())))")
                                .font(Typo.caption)
                                .monospacedDigit()
                                .foregroundStyle(Palette.up)
                        }
                    }
                }
                .padding(.horizontal, 4)
                .padding(.vertical, 9)
            }
        }
    }
}

// MARK: Verification

private struct VerificationSection: View {
    var asset: Asset
    var onSelect: (Report) -> Void

    var body: some View {
        Card(padding: 16) {
            if asset.reports.isEmpty {
                Text("아직 제출된 실적이 없어요.")
                    .font(Typo.label)
                    .foregroundStyle(Palette.dim)
            }
            ForEach(asset.reports.reversed()) { report in
                Button {
                    onSelect(report)
                } label: {
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Text(Fmt.period(report.start, report.end))
                                .font(.system(size: 16, weight: .semibold))
                                .foregroundStyle(Palette.ink)
                            Spacer()
                            StatusChip(status: report.status)
                        }
                        HStack(spacing: 5) {
                            Text("보고 \(Fmt.metric(report.metric, unit: asset.metricUnit))")
                            if report.reference > 0 {
                                Text("· 기준 \(Fmt.metric(report.reference, unit: asset.metricUnit))")
                                Text("· \(asset.wasCorrected(report) ? "정정 전 편차" : "편차") \(Fmt.percent(bps: report.deviationBps))")
                                    .foregroundStyle(report.deviationBps > asset.toleranceBps ? Palette.warn : Palette.dim)
                            }
                        }
                        .font(.system(size: 13))
                        .monospacedDigit()
                        .foregroundStyle(Palette.dim)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                        StepsView(report: report)
                    }
                    .padding(.horizontal, 4)
                    .padding(.vertical, 12)
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
                if report.id != asset.reports.first?.id {
                    Hairline()
                }
            }
        }
    }
}

// MARK: Info

private struct InfoSection: View {
    var asset: Asset

    private var parts: [(String, Int, Color)] {
        let tones = [Palette.brand.opacity(0.5), Palette.brand.opacity(0.28), Palette.brand.opacity(0.15)]
        var out: [(String, Int, Color)] = [("투자자", asset.investorShareBps, Palette.brand)]
        for (i, split) in asset.splits.enumerated() {
            out.append((Fmt.splitRole(split.role), split.bps, tones[safe: i] ?? tones[2]))
        }
        return out
    }

    private var explanation: String {
        let rule = " 편차가 \(Fmt.percent(bps: asset.toleranceBps))를 넘으면 정산이 자동으로 막혀요."
        switch asset.assetType {
        case 0:
            return "계량기 발전량을 그대로 믿지 않아요. 검증기관이 그날 현장의 일사량으로 기대 발전량을 따로 계산해서 대조합니다." + rule
        case 1:
            return "선박이 보고한 절감량을 그대로 믿지 않아요. 검증기관이 항차의 거리와 속력으로 기준 소모량을 다시 계산해서 대조합니다." + rule
        default:
            return "제출된 실적을 검증기관이 독립 자료와 대조합니다." + rule
        }
    }

    var body: some View {
        Card {
            Text("수익을 나누는 방식")
                .font(Typo.heading)
                .foregroundStyle(Palette.ink)
            GeometryReader { proxy in
                HStack(spacing: 2) {
                    ForEach(Array(parts.enumerated()), id: \.offset) { _, part in
                        Rectangle()
                            .fill(part.2)
                            .frame(width: max(0, proxy.size.width * CGFloat(part.1) / 10_000 - 2))
                    }
                }
                .clipShape(.capsule)
            }
            .frame(height: 12)
            .padding(.top, 12)
            HStack(spacing: 14) {
                ForEach(Array(parts.enumerated()), id: \.offset) { _, part in
                    HStack(spacing: 5) {
                        Circle().fill(part.2).frame(width: 8, height: 8)
                        Text("\(part.0) \(Fmt.percent(bps: part.1))")
                    }
                }
            }
            .font(.system(size: 14, weight: .medium))
            .foregroundStyle(Palette.sub)
            .padding(.top, 10)
            Text("검증을 통과한 기간의 수익만 들어오고 위 비율대로 바로 나뉘어요. 투자자 몫은 보유 좌수에 비례해 쌓입니다.")
                .font(.system(size: 13))
                .foregroundStyle(Palette.dim)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 10)
        }

        Card {
            Text("실적을 믿는 근거")
                .font(Typo.heading)
                .foregroundStyle(Palette.ink)
            Text(explanation)
                .font(.system(size: 14))
                .foregroundStyle(Palette.sub)
                .lineSpacing(3)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 8)
        }

        Card {
            Text("발행 정보")
                .font(Typo.heading)
                .foregroundStyle(Palette.ink)
                .padding(.bottom, 6)
            InfoRow(label: "발행 좌수", value: Fmt.units(asset.totalUnits))
            InfoRow(label: "일반투자자 보유 한도", value: asset.retailCapUnits > 0 ? Fmt.units(asset.retailCapUnits) : "없음")
            InfoRow(label: "누적 정산 수익", value: Fmt.won(asset.totalRevenueSettled))
            InfoRow(label: "발행인", value: asset.issuer)
            InfoRow(label: "검증기관", value: asset.verifier)
            InfoRow(label: "수익권 토큰", value: "Token-2022 · 계좌 기본 동결")
            InfoRow(label: "등록 서류 해시", value: String(asset.docHash.prefix(12)) + "…")
            if let url = URL(string: asset.explorer) {
                Link(destination: url) {
                    HStack(spacing: 4) {
                        Text("솔라나에 기록된 내용 보기")
                        Image(systemName: "arrow.up.right").font(.system(size: 11, weight: .semibold))
                    }
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(Palette.brand)
                }
                .padding(.top, 8)
            }
        }

        Card {
            Text("유의사항")
                .font(Typo.heading)
                .foregroundStyle(Palette.ink)
            Text("수익권은 보유 승인을 받은 계좌끼리만 옮길 수 있고, 플랫폼을 거치지 않은 전송은 거부돼요. 배당은 설비 실적에 따라 달라지며 원금과 수익이 보장되지 않습니다. 화면의 사진은 같은 종류 설비의 참고 사진입니다.")
                .font(.system(size: 13))
                .foregroundStyle(Palette.dim)
                .lineSpacing(3)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 8)
        }
    }
}

// MARK: Report sheet

struct ReportSheet: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    var asset: Asset
    var reportIndex: Int

    var body: some View {
        // Read from the store so the sheet follows the chain while it is open.
        let live = store.asset(asset.id) ?? asset
        NavigationStack {
            ScrollView {
                if let report = live.reports.first(where: { $0.index == reportIndex }) {
                    VStack(alignment: .leading, spacing: 18) {
                        VStack(alignment: .leading, spacing: 12) {
                            StatusChip(status: report.status)
                            StepsView(report: report)
                        }
                        VStack(spacing: 0) {
                            InfoRow(label: "보고값", value: Fmt.metric(report.metric, unit: live.metricUnit), bold: true)
                            InfoRow(label: "기준값", value: report.reference > 0 ? Fmt.metric(report.reference, unit: live.metricUnit) : "검증 전")
                            if report.reference > 0 {
                                InfoRow(
                                    label: live.wasCorrected(report) ? "정정 전 편차" : "편차",
                                    value: "\(Fmt.percent(bps: report.deviationBps)) (허용 \(Fmt.percent(bps: live.toleranceBps)))",
                                    valueColor: report.deviationBps > live.toleranceBps ? Palette.warn : Palette.ink
                                )
                            }
                            InfoRow(label: "수익", value: Fmt.won(report.revenue))
                            InfoRow(label: "투자자 몫", value: report.status == ReportStatus.settled ? Fmt.won(report.investorAmount) : "정산 전")
                            InfoRow(label: "제출", value: Fmt.clock(report.submittedAt))
                            if report.verifiedAt > 0 { InfoRow(label: "대조", value: Fmt.clock(report.verifiedAt)) }
                            if report.settledAt > 0 { InfoRow(label: "정산", value: Fmt.clock(report.settledAt)) }
                        }
                        if report.status == ReportStatus.flagged {
                            Text("보고값이 기준값과 크게 달라 정산이 멈춰 있어요. 검증기관이 고쳐 승인하거나 반려해야 풀립니다.")
                                .font(.system(size: 14))
                                .foregroundStyle(Palette.warn)
                                .padding(12)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(Palette.warnSoft, in: .rect(cornerRadius: 12))
                        }
                        VStack(alignment: .leading, spacing: 12) {
                            Text("근거 자료")
                                .font(Typo.heading)
                                .foregroundStyle(Palette.ink)
                            if report.dataUri.hasPrefix("sim:") {
                                Text("데모에서 만든 모의 자료라 원본 파일은 없고 해시만 기록됐어요.")
                                    .font(.system(size: 14))
                                    .foregroundStyle(Palette.dim)
                            } else if let url = URL(string: "\(store.serverURL)/\(report.dataUri)") {
                                Link("보고 원본 파일", destination: url)
                            }
                            if report.evidenceUri.hasPrefix("http"), let url = URL(string: report.evidenceUri) {
                                Link("검증에 쓴 일사량 자료 (Open-Meteo)", destination: url)
                            } else if report.evidenceUri.hasPrefix("data/"), let url = URL(string: "\(store.serverURL)/\(report.evidenceUri)") {
                                Link("검증기관 계산 근거", destination: url)
                            }
                            if let url = URL(string: report.explorer) {
                                Link("솔라나에 기록된 내용 보기", destination: url)
                            }
                        }
                        .font(.system(size: 15, weight: .medium))
                        .tint(Palette.brand)
                    }
                    .padding(20)
                }
            }
            .navigationTitle(live.reports.first { $0.index == reportIndex }.map { "\(Fmt.period($0.start, $0.end)) 실적" } ?? "실적")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("닫기") { dismiss() }
                }
            }
        }
    }
}
