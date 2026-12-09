import Charts
import CryptoKit
import SwiftUI

enum DetailSection: String, CaseIterable, Identifiable, Hashable {
    case performance = "실적"
    case payouts = "배당"
    case market = "매매"
    case verification = "검증"
    case info = "정보"
    var id: String { rawValue }
}

struct AssetDetailView: View {
    @EnvironmentObject private var store: Store
    var assetId: Int
    var initialSection: DetailSection? = nil

    @State private var section: DetailSection = .performance
    @State private var didApplyInitial = false
    @State private var showingOrder = false
    @State private var showingTransfer = false
    @State private var showingSell = false
    @State private var buyFrom: BuyTarget?
    @State private var selectedReport: Report?

    var body: some View {
        Group {
            if let asset = store.asset(assetId) {
                let holding = store.holding(assetId)
                ScrollView {
                    VStack(spacing: 0) {
                        hero(asset)
                        VStack(alignment: .leading, spacing: 12) {
                            summary(asset, held: holding?.units ?? 0, subscription: store.subscription(assetId))
                            LazyVStack(alignment: .leading, spacing: 12, pinnedViews: [.sectionHeaders]) {
                                Section {
                                    switch section {
                                    case .performance: PerformanceSection(asset: asset)
                                    case .payouts: PayoutSection(asset: asset, holding: holding)
                                    case .market:
                                        MarketSection(
                                            asset: asset,
                                            holding: holding,
                                            onBuy: { buyFrom = BuyTarget(seller: $0) },
                                            onSell: { showingSell = true },
                                            onTransfer: { showingTransfer = true }
                                        )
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
                    orderBar(asset, holding: holding)
                }
                .sheet(isPresented: $showingOrder) {
                    OrderFlow(asset: asset)
                }
                .sheet(isPresented: $showingTransfer) {
                    TransferSheet(asset: asset, held: holding?.units ?? 0, locked: (holding?.locked ?? 0) + (holding?.listed ?? 0))
                        .presentationDetents([.large])
                }
                .sheet(item: $buyFrom) { target in
                    BuyFlow(asset: asset, preferredSeller: target.seller)
                }
                .sheet(isPresented: $showingSell) {
                    SellSheet(asset: asset)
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
            if !didApplyInitial, let asset = store.asset(assetId) {
                // A product still being issued has no performance yet; its issuance comes first.
                section = initialSection ?? (asset.isIssued ? .performance : .info)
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
                PhotoLabel(parts: [Fmt.assetType(asset.assetType), Fmt.stage(asset.stage)])
                    .padding(14)
            }
            .overlay(alignment: .bottomTrailing) {
                Text("참고 사진")
                    .font(.system(size: 11))
                    .foregroundStyle(.white.opacity(0.85))
                    .padding(14)
            }
    }

    private func summary(_ asset: Asset, held: Int, subscription: Subscription?) -> some View {
        Card {
            StageChip(asset: asset)
                .padding(.bottom, 10)
            Text(asset.name)
                .font(.system(size: 22, weight: .bold))
                .foregroundStyle(Palette.ink)
            Text(asset.location)
                .font(.system(size: 14))
                .foregroundStyle(Palette.dim)
                .padding(.top, 3)

            if asset.isIssued {
                operatingFacts(asset, held: held)
            } else {
                issuanceFacts(asset, subscription: subscription)
            }
        }
    }

    @ViewBuilder
    private func operatingFacts(_ asset: Asset, held: Int) -> some View {
        if asset.isRedeemed {
            redeemedFacts(asset)
        } else {
            yieldFacts(asset, held: held)
        }
    }

    @ViewBuilder
    private func redeemedFacts(_ asset: Asset) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(Fmt.won(asset.redemptionAmount))
                .font(Typo.amount(30))
                .monospacedDigit()
                .foregroundStyle(Palette.ink)
            Text("만기 상환금")
                .font(.system(size: 14))
                .foregroundStyle(Palette.sub)
        }
        .padding(.top, 14)
        Text("\(asset.redeemedAt > 0 ? "\(Fmt.fullDay(asset.redeemedAt)) " : "")상환 · 수익권 \(Fmt.units(asset.unitsRetired)) 소각. 쌓인 배당과 상환금은 그대로 받을 수 있어요.")
            .font(Typo.caption)
            .foregroundStyle(Palette.dim)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.top, 3)
        let claimable = store.holding(asset.id)?.claimable ?? 0
        let columns = [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)]
        LazyVGrid(columns: columns, spacing: 8) {
            StatTile(label: "1좌 가격", value: Fmt.won(asset.unitPrice))
            StatTile(label: "좌당 상환", value: asset.unitsSold > 0 ? Fmt.won(asset.redemptionAmount / asset.unitsSold) : "-")
            StatTile(label: "발행 금액", value: Fmt.compactWon(asset.unitsSold * asset.unitPrice))
            StatTile(label: "내가 받을 금액", value: claimable > 0 ? Fmt.won(claimable) : "없음",
                     valueColor: claimable > 0 ? Palette.up : Palette.ink)
        }
        .padding(.top, 16)
    }

    @ViewBuilder
    private func yieldFacts(_ asset: Asset, held: Int) -> some View {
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
            StatTile(label: "발행 금액", value: Fmt.compactWon(asset.unitsSold * asset.unitPrice))
            StatTile(label: "내 보유", value: held > 0 ? Fmt.units(held) : "없음")
        }
        .padding(.top, 16)

        VStack(alignment: .leading, spacing: 7) {
            HStack {
                Text("발행 현황")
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
                Text("발행 \(Fmt.units(asset.unitsSold))")
                Spacer()
                Text("승인 \(Fmt.units(asset.totalUnits))")
            }
            .font(Typo.caption)
            .monospacedDigit()
            .foregroundStyle(Palette.dim)
        }
        .padding(.top, 18)
    }

    @ViewBuilder
    private func issuanceFacts(_ asset: Asset, subscription: Subscription?) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(Fmt.compactWon(asset.totalUnits * asset.unitPrice))
                    .font(Typo.amount(34))
                    .tracking(-0.6)
                    .monospacedDigit()
                    .foregroundStyle(Palette.ink)
                Text("모집 금액")
                    .font(.system(size: 14))
                    .foregroundStyle(Palette.sub)
            }
            Text(stageLine(asset))
                .font(Typo.caption)
                .foregroundStyle(asset.stage == .cancelled ? Palette.bad : Palette.dim)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.top, 14)

        let columns = [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)]
        LazyVGrid(columns: columns, spacing: 8) {
            StatTile(label: "1좌 가격", value: Fmt.won(asset.unitPrice))
            StatTile(label: "최소 모집", value: "\(Fmt.units(asset.minUnits)) (\(Int((asset.minRatio * 100).rounded()))%)")
            StatTile(label: "청약 기간", value: asset.offeringEnd > 0 ? "\(Fmt.day(asset.offeringStart)) ~ \(Fmt.day(asset.offeringEnd))" : "미정")
            StatTile(label: "내 청약", value: subscription.map { Fmt.units($0.requested) } ?? "없음",
                     valueColor: subscription == nil ? Palette.ink : Palette.brand)
        }
        .padding(.top, 16)

        if asset.stage != .review {
            VStack(alignment: .leading, spacing: 7) {
                HStack {
                    Text("청약 현황")
                        .font(.system(size: 14, weight: .medium))
                        .foregroundStyle(Palette.sub)
                    Spacer()
                    Text(Fmt.subscriptionLevel(asset))
                        .font(.system(size: 15, weight: .bold))
                        .monospacedDigit()
                        .foregroundStyle(asset.unitsRequested >= asset.minUnits ? Palette.brand : Palette.sub)
                }
                SubscriptionBar(asset: asset, height: 8)
                HStack {
                    Text("\(asset.subscriberCount)명 · \(Fmt.units(asset.unitsRequested)) 청약")
                    Spacer()
                    Text("모집 \(Fmt.units(asset.totalUnits))")
                }
                .font(Typo.caption)
                .monospacedDigit()
                .foregroundStyle(Palette.dim)
                Text("세로선은 최소 모집 수량이에요. 마감 때 넘지 못하면 발행이 취소되고 청약금은 전액 환불돼요.")
                    .font(.system(size: 12))
                    .foregroundStyle(Palette.dim)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 2)
            }
            .padding(.top, 18)
        }
    }

    private func stageLine(_ asset: Asset) -> String {
        switch asset.stage {
        case .review: return "전자등록기관이 증권신고서와 서류를 심사하고 있어요. 승인되면 청약이 열려요."
        case .upcoming: return "청약 시작 \(Fmt.deadline(asset.offeringStart))"
        case .offering: return "청약 마감 \(Fmt.deadline(asset.offeringEnd)) · \(Fmt.timeLeft(asset.offeringEnd))"
        case .closing: return "청약 기간이 끝났어요. 마감과 배정을 기다리고 있어요."
        case .cancelled: return "최소 모집 수량에 못 미쳐 발행이 취소됐어요. 청약금은 전액 돌려드려요."
        case .operating, .redeemed: return ""
        }
    }

    @ViewBuilder
    private func orderBar(_ asset: Asset, holding: Holding?) -> some View {
        let stage = asset.stage
        if stage == .operating {
            tradeBar(asset, holding: holding)
        } else {
            let title: String = {
                switch stage {
                case .offering: return "청약하기"
                case .closing: return "배정 대기 중"
                case .review: return "심사 대기 중"
                case .upcoming: return "청약 시작 전"
                case .cancelled: return "발행이 취소된 상품이에요"
                case .redeemed: return "상환이 끝난 상품이에요"
                case .operating: return ""
                }
            }()
            GlassEffectContainer(spacing: 10) {
                Button {
                    showingOrder = true
                } label: {
                    Text(title)
                        .font(.system(size: 17, weight: .semibold))
                        .frame(maxWidth: .infinity)
                        .frame(height: 38)
                }
                .buttonStyle(.glassProminent)
                .tint(Palette.brand)
                .disabled(stage != .offering)
                .accessibilityIdentifier("order-open")
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 6)
        }
    }

    /// For a product paying out: sell on the left in blue, buy on the right in red,
    /// the way a Korean brokerage app lays them out.
    private func tradeBar(_ asset: Asset, holding: Holding?) -> some View {
        let mine = store.state?.account.wallet ?? ""
        let canBuy = asset.listings.contains { $0.seller != mine && $0.units > 0 }
        let canSell = (holding?.transferable ?? 0) > 0
        return GlassEffectContainer(spacing: 10) {
            HStack(spacing: 10) {
                Button {
                    showingSell = true
                } label: {
                    Text("매도")
                        .font(.system(size: 17, weight: .semibold))
                        .frame(maxWidth: .infinity)
                        .frame(height: 38)
                }
                .buttonStyle(.glassProminent)
                .tint(Palette.down)
                .disabled(!canSell)
                .accessibilityIdentifier("trade-sell")
                Button {
                    buyFrom = BuyTarget(seller: nil)
                } label: {
                    Text(canBuy ? "매수" : "매도 주문 없음")
                        .font(.system(size: 17, weight: .semibold))
                        .frame(maxWidth: .infinity)
                        .frame(height: 38)
                }
                .buttonStyle(.glassProminent)
                .tint(Palette.up)
                .disabled(!canBuy)
                .accessibilityIdentifier("order-open")
            }
        }
        .padding(.horizontal, 16)
        .padding(.bottom, 6)
    }
}

/// Which sell order the buy sheet opens on; nil picks the cheapest.
struct BuyTarget: Identifiable {
    var seller: String?
    var id: String { seller ?? "cheapest" }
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
        Card {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("검증된 탄소감축량")
                        .font(.system(size: 14, weight: .medium))
                        .foregroundStyle(Palette.sub)
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text(Fmt.co2(kg: asset.totalCo2Kg))
                            .font(Typo.amount(26))
                            .monospacedDigit()
                            .foregroundStyle(Palette.ink)
                            .contentTransition(.numericText())
                        Text("CO₂")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(Palette.sub)
                    }
                }
                Spacer()
                Image(systemName: "leaf.fill")
                    .font(.system(size: 16))
                    .foregroundStyle(Palette.good)
                    .frame(width: 38, height: 38)
                    .background(Palette.goodSoft, in: .circle)
            }
            Text("대조를 통과해 정산까지 끝난 \(Fmt.metricName(asset.metricUnit)) \(Fmt.metric(asset.totalMetricVerified, unit: asset.metricUnit))에 \(Fmt.co2Factor(asset))를 곱한 값이에요. 보류되거나 반려된 실적은 들어가지 않아요.")
                .font(.system(size: 12.5))
                .foregroundStyle(Palette.dim)
                .lineSpacing(2)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 8)
        }
        .accessibilityIdentifier("co2-card")

        CarbonValueCard(asset: asset)
        TrustCard(asset: asset)

        Card(padding: 16) {
            Text("실적이 통과하는 조건")
                .font(Typo.heading)
                .foregroundStyle(Palette.ink)
                .padding(.bottom, 10)
            MethodRow(icon: "signature", title: "계량기 서명",
                      detail: "설비 계량기(\(asset.shortMeter.isEmpty ? "등록된 키" : asset.shortMeter))가 서명한 값만 제출할 수 있어요. 서명 뒤에 값을 바꾸면 프로그램이 거부해요.")
            MethodRow(icon: "checkmark.seal", title: "검증기관 \(max(asset.verifiers.count, 1))곳 중 \(asset.quorum)곳",
                      detail: "\(asset.verifiers.isEmpty ? asset.verifier : asset.verifiers.joined(separator: " · ")) 가운데 \(asset.quorum)곳이 각자 기준값을 내야 대조가 끝나요. 기준값은 그 가운데 중앙값을 써요.")
            MethodRow(icon: "gauge.with.needle", title: "허용 편차 \(Fmt.percent(bps: asset.toleranceBps))",
                      detail: "넘으면 정산이 막히고, 검증기관 \(asset.quorum)곳이 함께 서명해야 고쳐 승인하거나 반려할 수 있어요.")
        }
        .accessibilityIdentifier("verification-method")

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
                        HStack(spacing: 10) {
                            Label(report.meterSigned ? "계량기 서명 확인" : "서명 없음", systemImage: "signature")
                                .foregroundStyle(report.meterSigned ? Palette.good : Palette.dim)
                            Label("검증기관 \(min(report.attestations.count, asset.quorum))/\(asset.quorum)", systemImage: "checkmark.seal")
                                .foregroundStyle(report.attestations.count >= asset.quorum ? Palette.good : Palette.sub)
                            if report.slashed {
                                Label("보증금 \(Fmt.won(report.slashAmount)) 투자자에게", systemImage: "arrow.uturn.right.circle")
                                    .foregroundStyle(Palette.bad)
                            }
                        }
                        .font(.system(size: 12, weight: .medium))
                        .labelStyle(CompactLabel())
                        StepsView(report: report)
                    }
                    .padding(.horizontal, 4)
                    .padding(.vertical, 12)
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("report-row-\(report.index)")
                if report.id != asset.reports.first?.id {
                    Hairline()
                }
            }
        }
    }
}

/// One rule of the verification method, with an icon.
private struct MethodRow: View {
    var icon: String
    var title: String
    var detail: String

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: icon)
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(Palette.brand)
                .frame(width: 30, height: 30)
                .background(Palette.brandSoft, in: .circle)
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(Palette.ink)
                Text(detail)
                    .font(.system(size: 13))
                    .foregroundStyle(Palette.dim)
                    .lineSpacing(2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 0)
        }
        .padding(.vertical, 6)
    }
}

/// Icon and text close together, for small inline badges.
struct CompactLabel: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 3) {
            configuration.icon.font(.system(size: 11, weight: .semibold))
            configuration.title
        }
    }
}

// MARK: Info

// MARK: Issuance

/// The issuance steps every product goes through, as recorded on chain.
private struct IssuanceTimeline: View {
    var asset: Asset

    private enum StepState { case done, current, todo, stop }
    private struct Step {
        var title: String
        var detail: String
        var state: StepState
    }

    private var steps: [Step] {
        let stage = asset.stage
        let approved = asset.approvedAt > 0 || stage == .operating || stage == .redeemed || stage == .cancelled || stage == .closing
        let names = asset.docs.prefix(2).map(\.name).joined(separator: ", ")

        let allocation: Step = {
            switch stage {
            case .operating, .redeemed:
                let detail: String
                if let ratio = asset.allocationRatio, ratio < 0.9999 {
                    detail = "\(Fmt.units(asset.unitsRequested)) 청약 · 안분배정 \(Fmt.pct(ratio)) · \(Fmt.units(asset.unitsSold)) 발행"
                } else {
                    detail = "전량 배정 · \(Fmt.units(asset.unitsSold)) 발행"
                }
                return Step(title: "마감·배정", detail: asset.issuedAt > 0 ? "\(detail) · \(Fmt.clock(asset.issuedAt))" : detail, state: .done)
            case .cancelled:
                return Step(title: "발행 취소", detail: "최소 모집 \(Fmt.units(asset.minUnits)) 미달 · 청약금 전액 환불", state: .stop)
            case .closing:
                return Step(title: "마감·배정", detail: "청약 기간 종료 · 배정과 발행을 기다리는 중", state: .current)
            default:
                return Step(title: "마감·배정", detail: "청약이 모집 수량을 넘으면 청약 수량에 비례해 나눠 배정해요", state: .todo)
            }
        }()

        return [
            Step(title: "서류 등록",
                 detail: asset.docs.isEmpty ? "등록된 서류 없음" : "\(names)\(asset.docs.count > 2 ? " 등" : "") \(asset.docs.count)건 · 해시 기록",
                 state: .done),
            Step(title: "발행 심사 승인",
                 detail: asset.approvedAt > 0 ? "전자등록기관 · \(Fmt.clock(asset.approvedAt))" : "전자등록기관이 심사하고 있어요",
                 state: approved ? .done : .current),
            Step(title: "청약",
                 detail: asset.offeringEnd > 0
                    ? "\(Fmt.day(asset.offeringStart)) ~ \(Fmt.deadline(asset.offeringEnd)) · \(asset.subscriberCount)명 \(Fmt.units(asset.unitsRequested))"
                    : "기간 미정",
                 state: stage == .offering ? .current : (approved && stage != .upcoming ? .done : .todo)),
            allocation,
            Step(title: "운용",
                 detail: asset.isIssued
                    ? "실적 \(asset.settledReports.count)건 정산 · 총량 대사 \(asset.supplyChecks)회"
                    : (stage == .cancelled ? "발행되지 않았어요" : "발행 후 실적 대조와 배당이 시작돼요"),
                 state: stage == .operating ? .current : (stage == .redeemed ? .done : .todo)),
            Step(title: "만기 상환",
                 detail: stage == .redeemed
                    ? "\(Fmt.won(asset.redemptionAmount)) 배분 · 수익권 \(Fmt.units(asset.unitsRetired)) 소각\(asset.redeemedAt > 0 ? " · \(Fmt.clock(asset.redeemedAt))" : "")"
                    : (asset.maturityAt > 0 && stage != .cancelled
                        ? "만기 \(Fmt.fullDay(asset.maturityAt))에 남은 가치를 보유 좌수대로 나누고 수익권을 소각해요"
                        : "만기에 남은 가치를 나누고 수익권을 소각해요"),
                 state: stage == .redeemed ? .done : .todo),
        ]
    }

    private func color(_ state: StepState) -> Color {
        switch state {
        case .done, .current: return Palette.brand
        case .stop: return Palette.bad
        case .todo: return Palette.line
        }
    }

    var body: some View {
        let list = steps
        Card {
            HStack {
                Text("발행 과정")
                    .font(Typo.heading)
                    .foregroundStyle(Palette.ink)
                Spacer()
                StageChip(asset: asset)
            }
            .padding(.bottom, 14)
            ForEach(Array(list.enumerated()), id: \.offset) { index, step in
                HStack(alignment: .top, spacing: 12) {
                    VStack(spacing: 0) {
                        Circle()
                            .fill(step.state == .current ? Palette.surface : color(step.state))
                            .stroke(color(step.state), lineWidth: step.state == .current ? 2.5 : 0)
                            .frame(width: 12, height: 12)
                            .padding(.top, 4)
                        if index < list.count - 1 {
                            Rectangle()
                                .fill(step.state == .done ? Palette.brand : Palette.line)
                                .frame(width: 2)
                                .frame(maxHeight: .infinity)
                        }
                    }
                    .frame(width: 12)
                    VStack(alignment: .leading, spacing: 3) {
                        HStack(spacing: 6) {
                            Text(step.title)
                                .font(.system(size: 15, weight: .semibold))
                                .foregroundStyle(step.state == .todo ? Palette.dim : step.state == .stop ? Palette.bad : Palette.ink)
                            if step.state == .current {
                                Chip(text: "진행 중", tone: .brand)
                            }
                        }
                        Text(step.detail)
                            .font(.system(size: 13))
                            .monospacedDigit()
                            .foregroundStyle(Palette.dim)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(.bottom, index < list.count - 1 ? 16 : 0)
                    Spacer(minLength: 0)
                }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("issuance-timeline")
    }
}

/// Filed documents. Only their hashes are on chain; anyone can fetch a file and
/// check that it is the one that was filed.
private struct DocumentsCard: View {
    @EnvironmentObject private var store: Store
    var asset: Asset

    private enum Check: Equatable { case checking, match, mismatch, unreachable }
    @State private var checks: [Int: Check] = [:]

    var body: some View {
        Card(padding: 16) {
            HStack {
                Text("등록 서류")
                    .font(Typo.heading)
                    .foregroundStyle(Palette.ink)
                Spacer()
                if asset.docs.contains(where: { $0.uri != nil }) {
                    AsyncButton {
                        for doc in asset.docs where doc.uri != nil { await check(doc) }
                    } label: {
                        Text("모두 대조")
                    }
                    .buttonStyle(PillButtonStyle(kind: .soft))
                    .accessibilityIdentifier("doc-check-all")
                }
            }
            .padding(.horizontal, 4)
            Text("서류 원문은 체인 밖에 두고 SHA-256 해시만 기록해요. 받은 파일의 해시가 기록과 같으면 등록 뒤에 바뀌지 않은 서류입니다.")
                .font(.system(size: 12.5))
                .foregroundStyle(Palette.dim)
                .lineSpacing(2)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 4)
                .padding(.top, 6)
                .padding(.bottom, 6)
            if asset.docs.isEmpty {
                Text("등록된 서류가 없어요.")
                    .font(Typo.label)
                    .foregroundStyle(Palette.dim)
                    .padding(4)
            }
            ForEach(asset.docs) { doc in
                HStack(spacing: 10) {
                    Image(systemName: "doc.text")
                        .font(.system(size: 15))
                        .foregroundStyle(Palette.sub)
                        .frame(width: 34, height: 34)
                        .background(Palette.sunken, in: .rect(cornerRadius: 10))
                    VStack(alignment: .leading, spacing: 2) {
                        Text(doc.name)
                            .font(.system(size: 15, weight: .medium))
                            .foregroundStyle(Palette.ink)
                        Text("SHA-256 \(doc.shortHash)")
                            .font(.system(size: 12, design: .monospaced))
                            .foregroundStyle(Palette.dim)
                    }
                    Spacer(minLength: 6)
                    trailing(doc)
                }
                .padding(.horizontal, 4)
                .padding(.vertical, 8)
            }
        }
    }

    @ViewBuilder
    private func trailing(_ doc: AssetDocument) -> some View {
        if doc.uri == nil {
            Text("원문 없음(데모)")
                .font(Typo.caption)
                .foregroundStyle(Palette.dim)
        } else {
            switch checks[doc.kind] {
            case .checking:
                ProgressView().controlSize(.small)
            case .match:
                Chip(text: "일치", tone: .good)
                    .accessibilityIdentifier("doc-result-\(doc.kind)")
            case .mismatch:
                Chip(text: "불일치", tone: .bad)
                    .accessibilityIdentifier("doc-result-\(doc.kind)")
            case .unreachable:
                Button("다시") { Task { await check(doc) } }
                    .buttonStyle(PillButtonStyle(kind: .soft))
            case nil:
                Button("원문 대조") { Task { await check(doc) } }
                    .buttonStyle(PillButtonStyle(kind: .soft))
                    .accessibilityIdentifier("doc-check-\(doc.kind)")
            }
        }
    }

    private func check(_ doc: AssetDocument) async {
        guard let uri = doc.uri else { return }
        withAnimation(.snappy) { checks[doc.kind] = .checking }
        guard let data = await store.download(uri) else {
            withAnimation(.snappy) { checks[doc.kind] = .unreachable }
            store.show("\(doc.name) 원문을 받지 못했어요", isError: true)
            return
        }
        let digest = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
        let same = digest == doc.hash.lowercased()
        withAnimation(.snappy) { checks[doc.kind] = same ? .match : .mismatch }
    }
}

/// The registrar's check that the tokens in existence match the issued units.
private struct SupplyCard: View {
    var asset: Asset

    var body: some View {
        let issued = asset.isIssued
        Card {
            HStack {
                Text("총량 대사")
                    .font(Typo.heading)
                    .foregroundStyle(Palette.ink)
                Spacer()
                if issued {
                    Chip(text: asset.supplyMatches ? "일치" : "불일치", tone: asset.supplyMatches ? .good : .bad)
                } else {
                    Chip(text: "발행 전", tone: .neutral)
                }
            }
            .padding(.bottom, 6)
            InfoRow(label: "장부상 발행 수량", value: Fmt.units(asset.unitsSold))
            if asset.unitsRetired > 0 {
                InfoRow(label: "만기 소각", value: Fmt.units(asset.unitsRetired))
            }
            InfoRow(label: "체인 위 토큰 수량", value: asset.mintSupply.map(Fmt.units) ?? "읽지 못함")
            InfoRow(label: "마지막 대사", value: asset.supplyCheckedAt > 0 ? "\(Fmt.clock(asset.supplyCheckedAt)) · 누적 \(asset.supplyChecks)회" : "아직 없음")
            Text("전자등록기관이 체인 위 토큰 수량과 장부의 발행 수량을 맞춰 보고 결과를 기록해요. 둘이 다르면 프로그램이 대사를 거부합니다.")
                .font(.system(size: 12.5))
                .foregroundStyle(Palette.dim)
                .lineSpacing(2)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 6)
        }
    }
}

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
            return "계량기 발전량을 그대로 믿지 않아요. 계량기가 서명한 값만 받고, 검증기관 \(asset.quorum)곳이 그날 현장의 일사량으로 기대 발전량을 따로 계산해서 대조합니다." + rule
        case 1:
            return "선박이 보고한 절감량을 그대로 믿지 않아요. 연료 계량기가 서명한 값만 받고, 검증기관 \(asset.quorum)곳이 항차의 거리와 속력으로 기준 소모량을 다시 계산해서 대조합니다." + rule
        default:
            return "제출된 실적을 검증기관이 독립 자료와 대조합니다." + rule
        }
    }

    var body: some View {
        IssuanceTimeline(asset: asset)
        DocumentsCard(asset: asset)
        SupplyCard(asset: asset)
        ReserveCard(asset: asset)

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
            InfoRow(label: "발행 승인 좌수", value: Fmt.units(asset.totalUnits))
            InfoRow(label: "최소 모집", value: Fmt.units(asset.minUnits))
            InfoRow(label: "일반투자자 1인당 한도", value: asset.retailCapUnits > 0 ? Fmt.units(asset.retailCapUnits) : "없음")
            InfoRow(label: "누적 정산 수익", value: Fmt.won(asset.totalRevenueSettled))
            InfoRow(label: "발행인", value: asset.issuer)
            InfoRow(label: "검증기관", value: asset.verifierText)
            InfoRow(label: "계량기 키", value: asset.shortMeter.isEmpty ? "없음" : asset.shortMeter)
            InfoRow(label: "만기", value: asset.maturityAt > 0 ? Fmt.fullDay(asset.maturityAt) : "없음")
            InfoRow(label: "수익권 토큰", value: "Token-2022 · 계좌 기본 동결")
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
            Text("청약금은 마감 때까지 따로 보관되고, 청약이 모집 수량을 넘으면 청약 수량에 비례해 배정한 뒤 남는 금액을 돌려드려요. 수익권은 보유 승인을 받은 계좌끼리만 사고팔거나 옮길 수 있고, 플랫폼을 거치지 않은 전송은 거부돼요. 만기에는 남은 가치를 보유 좌수대로 나누고 수익권을 소각합니다. 배당은 설비 실적에 따라 달라지며 원금과 수익이 보장되지 않습니다. 화면의 사진은 참고 사진입니다.")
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
                        StatusChip(status: report.status)
                        VerificationScene(asset: live, report: report)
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
                            InfoRow(label: "계량기 서명", value: report.meterSigned ? "확인됨" : "없음",
                                    valueColor: report.meterSigned ? Palette.good : Palette.dim)
                            InfoRow(label: "검증기관 대조", value: "\(report.attestations.count)곳 / 필요 \(live.quorum)곳")
                            ForEach(Array(report.attestations.enumerated()), id: \.offset) { _, a in
                                InfoRow(label: "  \(a.verifier)", value: "기준 \(Fmt.metric(a.reference, unit: live.metricUnit))")
                            }
                            InfoRow(label: "수익", value: Fmt.won(report.revenue))
                            InfoRow(label: "투자자 몫", value: report.status == ReportStatus.settled ? Fmt.won(report.investorAmount) : "정산 전")
                            if report.slashed {
                                InfoRow(label: "운용사 보증금 몰수", value: "\(Fmt.won(report.slashAmount)) 투자자에게", valueColor: Palette.bad)
                            }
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
