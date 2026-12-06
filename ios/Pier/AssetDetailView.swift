import SwiftUI

struct AssetDetailView: View {
    @EnvironmentObject private var store: Store
    var assetId: Int

    private enum Section: String, CaseIterable, Identifiable {
        case reports = "실적 검증"
        case payouts = "배당"
        case info = "정보"
        var id: String { rawValue }
    }

    @State private var section: Section = .reports
    @State private var showingBuy = false
    @State private var showingMove = false
    @State private var selectedReport: Report?

    var body: some View {
        Group {
            if let asset = store.asset(assetId) {
                let holding = store.holding(assetId)
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        hero(asset, held: holding?.units ?? 0)

                        ReportChart(asset: asset)
                            .glassCard(padding: 16)

                        Picker("보기", selection: $section) {
                            ForEach(Section.allCases) { Text($0.rawValue).tag($0) }
                        }
                        .pickerStyle(.segmented)

                        switch section {
                        case .reports: reports(asset)
                        case .payouts: payouts(asset, holding: holding)
                        case .info: AssetInfoView(asset: asset)
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 24)
                }
                .safeAreaInset(edge: .bottom) {
                    GlassEffectContainer(spacing: 10) {
                        HStack(spacing: 10) {
                            if (holding?.units ?? 0) > 0 {
                                Button {
                                    showingMove = true
                                } label: {
                                    Text("이전")
                                        .font(.headline)
                                        .padding(.vertical, 8)
                                        .padding(.horizontal, 12)
                                }
                                .buttonStyle(.glass)
                            }
                            Button {
                                showingBuy = true
                            } label: {
                                Text(asset.open ? "청약하기" : "모집 마감")
                                    .font(.headline)
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 8)
                            }
                            .buttonStyle(.glassProminent)
                            .disabled(!asset.open)
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 8)
                }
                .sheet(isPresented: $showingBuy) {
                    BuySheet(asset: asset)
                        .presentationDetents([.medium, .large])
                }
                .sheet(isPresented: $showingMove) {
                    MoveSheet(asset: asset, held: holding?.units ?? 0)
                        .presentationDetents([.medium, .large])
                }
                .sheet(item: $selectedReport) { report in
                    ReportSheet(asset: asset, reportIndex: report.index)
                        .presentationDetents([.medium, .large])
                }
            } else {
                LoadingOrError()
            }
        }
        .seaScreen()
        .navigationBarTitleDisplayMode(.inline)
        .toolbarVisibility(.hidden, for: .tabBar)
    }

    private func hero(_ asset: Asset, held: Int) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                TypeTag(text: Fmt.assetType(asset.assetType))
                Text(asset.location)
                    .font(.caption)
                    .foregroundStyle(Palette.dim)
            }
            Text(asset.name)
                .font(.title2.weight(.bold))
            VStack(alignment: .leading, spacing: 2) {
                Text(Fmt.yield(asset))
                    .font(.system(size: 40, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(asset.annualYield == nil ? Palette.dim : Palette.up)
                    .contentTransition(.numericText())
                Text(asset.annualYield == nil
                     ? "정산된 기간이 3건 넘으면 표시됩니다"
                     : "최근 \(Int(asset.yieldDays.rounded()))일 정산 실적을 1년으로 환산한 값")
                    .font(.caption)
                    .foregroundStyle(Palette.dim)
            }
            Divider().overlay(Palette.hairline)
            HStack(alignment: .top) {
                Labeled(label: "1좌", value: Fmt.won(asset.unitPrice))
                Labeled(label: "모집", value: "\(Int((asset.soldRatio * 100).rounded()))%")
                Labeled(label: "내 보유", value: Fmt.units(held))
            }
        }
        .glassCard(cornerRadius: 30, padding: 20)
    }

    private func reports(_ asset: Asset) -> some View {
        VStack(spacing: 0) {
            if asset.reports.isEmpty {
                Text("아직 제출된 실적이 없습니다.")
                    .font(.subheadline)
                    .foregroundStyle(Palette.dim)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            ForEach(asset.reports.reversed()) { report in
                Button {
                    selectedReport = report
                } label: {
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Text(Fmt.period(report.start, report.end))
                                .font(.headline)
                            Spacer()
                            StatusChip(status: report.status)
                        }
                        HStack(spacing: 6) {
                            Text("보고 \(Fmt.metric(report.metric, unit: asset.metricUnit))")
                            if report.reference > 0 {
                                Text("· 기준 \(Fmt.metric(report.reference, unit: asset.metricUnit))")
                                Text("· \(deviationLabel(report, asset)) \(Fmt.percent(bps: report.deviationBps))")
                                    .foregroundStyle(report.deviationBps > asset.toleranceBps ? Palette.warn : Palette.dim)
                            }
                        }
                        .font(.caption)
                        .foregroundStyle(Palette.dim)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                        StepsView(report: report)
                    }
                    .padding(.vertical, 12)
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
                if report.id != asset.reports.first?.id {
                    Divider().overlay(Palette.hairline)
                }
            }
        }
        .glassCard(padding: 16)
    }

    private func payouts(_ asset: Asset, holding: Holding?) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            if let holding {
                HStack(alignment: .top) {
                    Labeled(label: "받을 배당", value: Fmt.won(holding.claimable), valueColor: Palette.up)
                    Labeled(label: "받은 배당", value: Fmt.won(holding.claimed))
                    AsyncButton {
                        await store.act("claim", ["assetId": asset.id])
                    } label: {
                        Text("받기").font(.subheadline.weight(.semibold))
                    }
                    .buttonStyle(.glassProminent)
                    .disabled(holding.claimable <= 0)
                }
                .glassCard(padding: 16)
            }
            VStack(spacing: 0) {
                if asset.settledReports.isEmpty {
                    Text("아직 정산된 기간이 없습니다.")
                        .font(.subheadline)
                        .foregroundStyle(Palette.dim)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                ForEach(asset.settledReports.reversed()) { report in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text(Fmt.period(report.start, report.end))
                                .font(.subheadline.weight(.semibold))
                            Spacer()
                            Text(String(format: "1좌당 %.1f원", Double(report.investorAmount) / Double(max(1, asset.unitsSold))))
                                .font(.subheadline.weight(.semibold))
                                .monospacedDigit()
                        }
                        Text("수익 \(Fmt.won(report.revenue)) 중 투자자 몫 \(Fmt.won(report.investorAmount))")
                            .font(.caption)
                            .foregroundStyle(Palette.dim)
                    }
                    .padding(.vertical, 10)
                    if report.id != asset.settledReports.first?.id {
                        Divider().overlay(Palette.hairline)
                    }
                }
            }
            .glassCard(padding: 16)
        }
    }
}

private struct AssetInfoView: View {
    var asset: Asset

    private var parts: [(String, Int, Color)] {
        let tones = [Palette.mint.opacity(0.55), Palette.mint.opacity(0.32), Palette.mint.opacity(0.18)]
        var out: [(String, Int, Color)] = [("투자자", asset.investorShareBps, Palette.mint)]
        for (i, split) in asset.splits.enumerated() {
            out.append((Fmt.splitRole(split.role), split.bps, tones[safe: i] ?? tones[2]))
        }
        return out
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 10) {
                Text("수익을 나누는 방식").font(.headline)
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
                HStack(spacing: 14) {
                    ForEach(Array(parts.enumerated()), id: \.offset) { _, part in
                        HStack(spacing: 5) {
                            Circle().fill(part.2).frame(width: 8, height: 8)
                            Text("\(part.0) \(Fmt.percent(bps: part.1))")
                        }
                    }
                }
                .font(.footnote)
                Text("검증을 통과한 기간의 수익만 들어오고, 위 비율대로 바로 나뉩니다. 투자자 몫은 보유 좌수에 비례해 쌓입니다.")
                    .font(.caption)
                    .foregroundStyle(Palette.dim)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .glassCard()

            VStack(alignment: .leading, spacing: 8) {
                Text("실적을 믿는 근거").font(.headline)
                Text(explanation)
                    .font(.footnote)
                    .foregroundStyle(Palette.dim)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .glassCard()

            VStack(alignment: .leading, spacing: 10) {
                Text("기록된 정보").font(.headline)
                FactRow(label: "발행", value: "\(Fmt.number(asset.unitsSold)) / \(Fmt.units(asset.totalUnits))")
                FactRow(label: "일반투자자 한도", value: asset.retailCapUnits > 0 ? Fmt.units(asset.retailCapUnits) : "없음")
                FactRow(label: "누적 정산 수익", value: Fmt.won(asset.totalRevenueSettled))
                FactRow(label: "검증된 \(Fmt.metricName(asset.metricUnit))", value: Fmt.metric(asset.totalMetricVerified, unit: asset.metricUnit))
                FactRow(label: "발행인", value: asset.issuer)
                FactRow(label: "검증기관", value: asset.verifier)
                FactRow(label: "수익권 토큰", value: "Token-2022, 계좌 기본 동결")
                FactRow(label: "서류 해시", value: String(asset.docHash.prefix(16)) + "…")
                if let url = URL(string: asset.explorer) {
                    Link("솔라나에 기록된 내용 보기", destination: url)
                        .font(.footnote.weight(.semibold))
                }
            }
            .glassCard()
        }
    }

    private var explanation: String {
        let rule = " 편차가 \(Fmt.percent(bps: asset.toleranceBps))를 넘으면 정산이 자동으로 막힙니다."
        switch asset.assetType {
        case 0:
            return "계량기 발전량을 그대로 믿지 않습니다. 검증기관이 그날 현장의 일사량으로 기대 발전량을 따로 계산해서 대조합니다." + rule
        case 1:
            return "선박이 보고한 절감량을 그대로 믿지 않습니다. 검증기관이 항차의 거리와 속력으로 기준 소모량을 다시 계산해서 대조합니다." + rule
        default:
            return "제출된 실적을 검증기관이 독립 자료와 대조합니다." + rule
        }
    }
}

/// A report that was over tolerance but is now verified or settled was corrected
/// by the verifier; the recorded deviation is the one from before the correction.
private func deviationLabel(_ report: Report, _ asset: Asset) -> String {
    let corrected = report.deviationBps > asset.toleranceBps
        && (report.status == ReportStatus.verified || report.status == ReportStatus.settled)
    return corrected ? "정정 전 편차" : "편차"
}

// MARK: Sheets

private struct BuySheet: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    var asset: Asset
    @State private var units = 100

    var body: some View {
        let portfolio = store.state?.portfolio
        let held = store.holding(asset.id)?.units ?? 0
        let cost = units * asset.unitPrice
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    HStack(alignment: .firstTextBaseline) {
                        TextField("0", value: $units, format: .number)
                            .keyboardType(.numberPad)
                            .font(.system(size: 44, weight: .bold, design: .rounded))
                            .multilineTextAlignment(.trailing)
                            .monospacedDigit()
                        Text("좌")
                            .font(.title2)
                            .foregroundStyle(Palette.dim)
                    }
                    HStack(spacing: 10) {
                        ForEach([10, 100, 500], id: \.self) { step in
                            Button("+\(step)") { units += step }
                                .buttonStyle(.glass)
                        }
                        Spacer()
                        Button("지우기") { units = 0 }
                            .buttonStyle(.glass)
                    }
                    VStack(spacing: 10) {
                        FactRow(label: "결제 금액", value: Fmt.won(cost))
                        FactRow(label: "테스트 원화 잔액", value: Fmt.won(portfolio?.balance ?? 0))
                        FactRow(label: "남은 좌수", value: Fmt.units(asset.totalUnits - asset.unitsSold))
                        if portfolio?.approved == true, portfolio?.professional == false, asset.retailCapUnits > 0 {
                            FactRow(label: "내 한도", value: "\(Fmt.number(held)) / \(Fmt.units(asset.retailCapUnits))")
                        }
                    }
                    if portfolio?.approved != true {
                        Text("이 지갑은 보유 승인을 받지 않아서 청약이 거부됩니다. 눌러서 확인해 볼 수 있습니다.")
                            .font(.footnote)
                            .foregroundStyle(Palette.warn)
                    }
                    AsyncButton {
                        if await store.act("subscribe", ["assetId": asset.id, "units": units]) { dismiss() }
                    } label: {
                        Text("\(Fmt.won(cost)) 청약")
                            .font(.headline)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 8)
                    }
                    .buttonStyle(.glassProminent)
                    .disabled(units <= 0)
                    if (portfolio?.balance ?? 0) < cost {
                        AsyncButton {
                            await store.act("faucet")
                        } label: {
                            Text("테스트 원화 1,000만 원 받기")
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 4)
                        }
                        .buttonStyle(.glass)
                    }
                }
                .padding(20)
            }
            .navigationTitle("청약")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("닫기") { dismiss() }
                }
            }
        }
    }
}

private struct MoveSheet: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    var asset: Asset
    var held: Int
    @State private var to = ""
    @State private var units = 10

    var body: some View {
        let others = (store.state?.accounts ?? []).filter { $0.id != store.accountId }
        let target = others.contains { $0.id == to } ? to : (others.first?.id ?? "")
        NavigationStack {
            Form {
                Section {
                    Picker("받는 사람", selection: Binding(get: { target }, set: { to = $0 })) {
                        ForEach(others) { account in
                            Text("\(account.label) · \(account.status)").tag(account.id)
                        }
                    }
                    Stepper(value: $units, in: 1...max(1, held), step: 10) {
                        HStack {
                            Text("좌수")
                            Spacer()
                            Text(Fmt.units(units)).monospacedDigit()
                        }
                    }
                } footer: {
                    Text("보유 \(Fmt.units(held))")
                }
                Section {
                    AsyncButton {
                        if await store.act("transfer", ["assetId": asset.id, "to": target, "units": units]) { dismiss() }
                    } label: {
                        Text("이전").frame(maxWidth: .infinity)
                    }
                    .disabled(units <= 0 || units > held || target.isEmpty)
                    AsyncButton {
                        await store.act("direct-transfer", ["assetId": asset.id, "to": target, "units": units])
                    } label: {
                        Text("플랫폼을 거치지 않고 직접 보내 보기").frame(maxWidth: .infinity)
                    }
                    .disabled(units <= 0 || units > held || target.isEmpty)
                } footer: {
                    Text("수익권 토큰 계좌는 평소에 동결돼 있습니다. 이전은 플랫폼이 양쪽의 보유 자격을 확인한 뒤에만 되고, 직접 전송은 거부됩니다.")
                }
            }
            .navigationTitle("수익권 이전")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("닫기") { dismiss() }
                }
            }
        }
    }
}

private struct ReportSheet: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    var asset: Asset
    var reportIndex: Int

    var body: some View {
        // Read the report from the store so the sheet follows the chain while open.
        let live = store.asset(asset.id) ?? asset
        NavigationStack {
            ScrollView {
                if let report = live.reports.first(where: { $0.index == reportIndex }) {
                    VStack(alignment: .leading, spacing: 16) {
                        StatusChip(status: report.status)
                        StepsView(report: report)
                        VStack(spacing: 10) {
                            FactRow(label: "보고값", value: Fmt.metric(report.metric, unit: live.metricUnit))
                            FactRow(label: "기준값", value: report.reference > 0 ? Fmt.metric(report.reference, unit: live.metricUnit) : "검증 전")
                            if report.reference > 0 {
                                FactRow(
                                    label: deviationLabel(report, live),
                                    value: "\(Fmt.percent(bps: report.deviationBps)) (허용 \(Fmt.percent(bps: live.toleranceBps)))",
                                    valueColor: report.deviationBps > live.toleranceBps ? Palette.warn : .white
                                )
                            }
                            FactRow(label: "수익", value: Fmt.won(report.revenue))
                            FactRow(label: "투자자 몫", value: report.status == ReportStatus.settled ? Fmt.won(report.investorAmount) : "정산 전")
                            FactRow(label: "제출", value: Fmt.clock(report.submittedAt))
                            if report.verifiedAt > 0 { FactRow(label: "대조", value: Fmt.clock(report.verifiedAt)) }
                            if report.settledAt > 0 { FactRow(label: "정산", value: Fmt.clock(report.settledAt)) }
                        }
                        if report.status == ReportStatus.flagged {
                            Text("보고값이 기준값과 크게 달라 정산이 멈춰 있습니다. 검증기관이 고쳐 승인하거나 반려해야 풀립니다.")
                                .font(.footnote)
                                .foregroundStyle(Palette.warn)
                        }
                        VStack(alignment: .leading, spacing: 10) {
                            Text("근거 자료").font(.headline)
                            if report.dataUri.hasPrefix("sim:") {
                                Text("데모에서 즉석으로 만든 모의 자료라 원본 파일은 없고 해시만 기록됐습니다.")
                                    .font(.footnote)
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
                        .font(.subheadline)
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
