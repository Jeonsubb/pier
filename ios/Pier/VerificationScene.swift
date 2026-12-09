import Charts
import SwiftUI

// The verification of one report, drawn from the same files the verifiers used:
// for rooftop solar, the meter's hourly readings against the output expected
// from that day's measured irradiance; for a ship, the voyage's fuel against the
// recomputed baseline. A row of stamps then shows who checked it, in order.

private struct SolarHour: Identifiable {
    let hour: Int
    let expectedKwh: Double
    let meterKwh: Double
    var id: Int { hour }
}

private struct ShipLegData {
    let from: String
    let to: String
    let distanceNm: Double
    let speedKnots: Double
    let baselineKg: Double
    let reportedKg: Double
    let contractedRate: Double
}

private enum SceneData {
    case loading
    case solar([SolarHour])
    case ship(ShipLegData)
    /// Only the two daily figures are known (for example a simulated submission).
    case totals(simulated: Bool)
}

struct VerificationScene: View {
    @EnvironmentObject private var store: Store
    var asset: Asset
    var report: Report

    @State private var data: SceneData = .loading
    @State private var drawn = 0.0
    @State private var stampsShown = 0

    private var overTolerance: Bool { report.reference > 0 && report.deviationBps > asset.toleranceBps }
    private var gapColor: Color { overTolerance ? Palette.warn : Palette.brand }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            header
            chart
                .frame(height: 190)
            stampRow
        }
        .padding(16)
        .background(Palette.sunken.opacity(0.6), in: .rect(cornerRadius: 18))
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("verification-scene")
        .task(id: report.index) { await load() }
    }

    // MARK: Header

    private var header: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline) {
                Text(asset.assetType == 1 ? "항차 연료로 다시 계산" : "그날 일사량으로 다시 계산")
                    .font(Typo.heading)
                    .foregroundStyle(Palette.ink)
                Spacer()
                if report.status == ReportStatus.flagged {
                    Text("정산 보류")
                        .font(.system(size: 12, weight: .bold))
                        .foregroundStyle(Palette.warn)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .background(Palette.warnSoft, in: .capsule)
                }
            }
            if report.reference > 0 {
                HStack(spacing: 6) {
                    Text("편차 \(Fmt.percent(bps: report.deviationBps))")
                        .foregroundStyle(overTolerance ? Palette.warn : Palette.good)
                        .fontWeight(.semibold)
                    Text("허용 \(Fmt.percent(bps: asset.toleranceBps))")
                        .foregroundStyle(Palette.dim)
                    if asset.wasCorrected(report) {
                        Text("· 기준값으로 고쳐 정산")
                            .foregroundStyle(Palette.sub)
                    }
                }
                .font(.system(size: 13))
                .monospacedDigit()
            } else {
                Text("검증기관 대조 전이에요. 기준값이 나오면 두 값의 차이를 여기서 볼 수 있어요.")
                    .font(.system(size: 13))
                    .foregroundStyle(Palette.dim)
            }
        }
    }

    // MARK: Chart

    @ViewBuilder
    private var chart: some View {
        switch data {
        case .loading:
            ProgressView()
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        case .solar(let hours):
            solarChart(hours)
        case .ship(let leg):
            shipChart(leg)
        case .totals(let simulated):
            totalsChart(simulated: simulated)
        }
    }

    private func solarChart(_ hours: [SolarHour]) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Chart {
                ForEach(hours) { h in
                    let meter = h.meterKwh * drawn
                    AreaMark(
                        x: .value("시각", h.hour),
                        yStart: .value("기준", min(h.expectedKwh, meter)),
                        yEnd: .value("계량기", max(h.expectedKwh, meter))
                    )
                    .foregroundStyle(gapColor.opacity(overTolerance ? 0.28 : 0.16))
                    .interpolationMethod(.monotone)
                }
                ForEach(hours) { h in
                    LineMark(x: .value("시각", h.hour), y: .value("kWh", h.expectedKwh), series: .value("선", "기준"))
                        .foregroundStyle(Palette.brand)
                        .lineStyle(StrokeStyle(lineWidth: 2, dash: [5, 3]))
                        .interpolationMethod(.monotone)
                }
                ForEach(hours) { h in
                    LineMark(x: .value("시각", h.hour), y: .value("kWh", h.meterKwh * drawn), series: .value("선", "계량기"))
                        .foregroundStyle(overTolerance ? Palette.warn : Palette.ink)
                        .lineStyle(StrokeStyle(lineWidth: 2.2))
                        .interpolationMethod(.monotone)
                }
            }
            .chartXAxis {
                AxisMarks(values: .stride(by: 3)) { value in
                    AxisGridLine().foregroundStyle(Palette.line)
                    AxisValueLabel { if let h = value.as(Int.self) { Text("\(h)시") } }
                }
            }
            .chartYAxis {
                AxisMarks(position: .trailing, values: .automatic(desiredCount: 3)) { value in
                    AxisGridLine().foregroundStyle(Palette.line)
                    AxisValueLabel { if let v = value.as(Double.self) { Text("\(Int(v))") } }
                }
            }
            .chartLegend(.hidden)
            legend([
                (Palette.brand, "일사량으로 계산한 기준 (kWh)", true),
                (overTolerance ? Palette.warn : Palette.ink, "계량기 기록", false),
            ])
        }
    }

    private func shipChart(_ leg: ShipLegData) -> some View {
        let target = leg.baselineKg * (1 - leg.contractedRate)
        let rows: [(String, Double, Color)] = [
            ("기준 소모량", leg.baselineKg, Palette.dim.opacity(0.55)),
            ("계약 절감 적용", target, Palette.brand),
            ("보고된 소모량", leg.reportedKg, overTolerance ? Palette.warn : Palette.ink),
        ]
        return VStack(alignment: .leading, spacing: 8) {
            Chart {
                ForEach(rows, id: \.0) { row in
                    BarMark(x: .value("t", row.1 / 1000 * drawn), y: .value("항목", row.0), height: 22)
                        .foregroundStyle(row.2)
                        .cornerRadius(5)
                        .annotation(position: .trailing) {
                            Text(String(format: "%.1f t", row.1 / 1000))
                                .font(.system(size: 11.5, weight: .medium))
                                .monospacedDigit()
                                .foregroundStyle(Palette.sub)
                        }
                }
            }
            .chartXAxis(.hidden)
            .chartYAxis {
                AxisMarks { _ in AxisValueLabel().font(.system(size: 12)) }
            }
            Text("\(leg.from) → \(leg.to) · \(Int(leg.distanceNm)) 해리, 평균 \(String(format: "%.1f", leg.speedKnots)) 노트 · 계약 절감률 \(Int((leg.contractedRate * 100).rounded()))%")
                .font(.system(size: 12))
                .foregroundStyle(Palette.dim)
        }
    }

    private func totalsChart(simulated: Bool) -> some View {
        let reported = Double(report.metric)
        let reference = Double(report.reference)
        let corrected = asset.wasCorrected(report)
        // A correction overwrites the reported figure; the original comes back from the recorded deviation.
        let original = reference * (1 + Double(report.deviationBps) / 10_000)
        let rows: [(String, Double, Color)] = corrected
            ? [
                ("기준값", reference, Palette.brand),
                ("정정 전 보고값", original, Palette.warn),
                ("정산에 쓴 값", reported, Palette.ink),
            ]
            : [
                ("기준값", reference, Palette.brand),
                ("보고값", reported, overTolerance ? Palette.warn : Palette.ink),
            ]
        return VStack(alignment: .leading, spacing: 8) {
            Chart {
                ForEach(rows.filter { $0.1 > 0 }, id: \.0) { row in
                    BarMark(x: .value("값", row.1 * drawn), y: .value("항목", row.0), height: 24)
                        .foregroundStyle(row.2)
                        .cornerRadius(5)
                        .annotation(position: .trailing) {
                            Text(Fmt.metric(Int(row.1), unit: asset.metricUnit))
                                .font(.system(size: 11.5, weight: .medium))
                                .monospacedDigit()
                                .foregroundStyle(Palette.sub)
                        }
                }
            }
            .chartXAxis(.hidden)
            .chartYAxis { AxisMarks { _ in AxisValueLabel().font(.system(size: 12)) } }
            Text((simulated ? "시간별 원본 없음(모의 제출). 하루 합계만 비교해요." : "시간별 원본을 불러오지 못해 하루 합계만 비교해요.")
                 + (corrected ? " 정정 전 값은 기록된 편차로 되돌려 계산했어요." : ""))
                .font(.system(size: 12))
                .foregroundStyle(Palette.dim)
        }
    }

    private func legend(_ items: [(Color, String, Bool)]) -> some View {
        HStack(spacing: 14) {
            ForEach(items, id: \.1) { item in
                HStack(spacing: 5) {
                    Capsule()
                        .fill(item.0)
                        .frame(width: 14, height: item.2 ? 2 : 3)
                        .overlay {
                            if item.2 {
                                HStack(spacing: 2) { ForEach(0..<3, id: \.self) { _ in Rectangle().fill(item.0).frame(width: 3, height: 2) } }
                            }
                        }
                    Text(item.1)
                }
            }
            if report.reference > 0 {
                HStack(spacing: 5) {
                    RoundedRectangle(cornerRadius: 2).fill(gapColor.opacity(0.3)).frame(width: 12, height: 9)
                    Text("차이")
                }
            }
        }
        .font(.system(size: 11.5))
        .foregroundStyle(Palette.sub)
    }

    // MARK: Stamps

    private struct Stamp: Identifiable {
        let id: Int
        let icon: String
        let text: String
        let tint: Color
        let fill: Color
    }

    private var stamps: [Stamp] {
        var out: [Stamp] = []
        func add(_ icon: String, _ text: String, _ tint: Color, _ fill: Color) {
            out.append(Stamp(id: out.count, icon: icon, text: text, tint: tint, fill: fill))
        }
        if report.meterSigned {
            add("signature", "계량기 서명 확인", Palette.good, Palette.goodSoft)
        } else {
            add("signature", "계량기 서명 없음", Palette.dim, Palette.sunken)
        }
        for a in report.attestations.prefix(max(asset.quorum, report.attestations.count)) {
            add("checkmark.seal.fill", a.verifier.isEmpty ? "검증기관" : a.verifier, Palette.good, Palette.goodSoft)
        }
        let missing = max(0, asset.quorum - report.attestations.count)
        if missing > 0 && report.status == ReportStatus.submitted {
            add("hourglass", "검증기관 \(missing)곳 대조 대기", Palette.dim, Palette.sunken)
        }
        switch report.status {
        case ReportStatus.verified:
            if asset.wasCorrected(report) { add("pencil.and.outline", "고쳐 승인", Palette.warn, Palette.warnSoft) }
            add("clock", "통과 · 정산 대기", Palette.brand, Palette.brandSoft)
        case ReportStatus.flagged:
            add("pause.circle.fill", "정산 보류", Palette.warn, Palette.warnSoft)
        case ReportStatus.rejected:
            add("xmark.seal.fill", "반려", Palette.bad, Palette.badSoft)
        case ReportStatus.settled:
            if asset.wasCorrected(report) { add("pencil.and.outline", "고쳐 승인", Palette.warn, Palette.warnSoft) }
            add("wonsign.circle.fill", "정산 완료", Palette.good, Palette.goodSoft)
        default:
            break
        }
        if report.slashed {
            add("arrow.uturn.right.circle.fill", "보증금 \(Fmt.won(report.slashAmount)) 투자자에게", Palette.bad, Palette.badSoft)
        }
        return out
    }

    private var stampRow: some View {
        let all = stamps
        return FlowLayout(spacing: 6, lineSpacing: 6) {
            ForEach(all) { stamp in
                HStack(spacing: 4) {
                    Image(systemName: stamp.icon)
                        .font(.system(size: 11, weight: .bold))
                    Text(stamp.text)
                        .font(.system(size: 12, weight: .semibold))
                }
                .foregroundStyle(stamp.tint)
                .padding(.horizontal, 9)
                .padding(.vertical, 5)
                .background(stamp.fill, in: .capsule)
                .opacity(stamp.id < stampsShown ? 1 : 0)
                .scaleEffect(stamp.id < stampsShown ? 1 : 0.86)
                .accessibilityIdentifier("stamp-\(stamp.id)")
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel(all.map(\.text).joined(separator: ", "))
        .accessibilityIdentifier("verification-stamps")
    }

    // MARK: Loading

    private func load() async {
        let loaded = await fetchData()
        data = loaded
        drawn = 0
        stampsShown = 0
        withAnimation(.easeOut(duration: 0.7)) { drawn = 1 }
        // Stamps appear once, in order, within about 0.8 s.
        let count = stamps.count
        for i in 0..<count {
            try? await Task.sleep(for: .milliseconds(i == 0 ? 120 : min(160, 650 / max(count, 1))))
            withAnimation(.snappy(duration: 0.25)) { stampsShown = i + 1 }
        }
    }

    private func fetchData() async -> SceneData {
        if asset.assetType == 1 {
            return await loadShip() ?? .totals(simulated: report.dataUri.hasPrefix("sim:"))
        }
        return await loadSolar() ?? .totals(simulated: report.dataUri.hasPrefix("sim:"))
    }

    private func json(_ uri: String) async -> [String: Any]? {
        guard let data = await store.download(uri) else { return nil }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    }

    private var kstDay: String {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.timeZone = TimeZone(identifier: "Asia/Seoul")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: Date(timeIntervalSince1970: TimeInterval(report.start)))
    }

    private func hourOf(_ time: String) -> Int? {
        // "2026-11-07T13:00"
        guard let t = time.split(separator: "T").last, let h = Int(t.prefix(2)) else { return nil }
        return h
    }

    private func loadSolar() async -> SceneData? {
        // A simulated submission ("sim:solar:<day>:<factor>") is the irradiance-based expectation
        // times a factor, the same way the data collector made it (adapters/solar.ts simulateMeter).
        var simFactor: Double?
        if report.dataUri.hasPrefix("sim:solar:") {
            let parts = report.dataUri.split(separator: ":")
            if parts.count >= 4 { simFactor = Double(parts[3]) }
        }
        var meterByHour: [Int: Double] = [:]
        if simFactor == nil {
            guard report.dataUri.hasPrefix("data/"), let meter = await json(report.dataUri),
                  let meterRows = meter["hourly"] as? [[String: Any]] else { return nil }
            for row in meterRows {
                if let h = hourOf(row["time"] as? String ?? ""), let wh = (row["meterWh"] as? NSNumber)?.doubleValue {
                    meterByHour[h] = wh / 1000
                }
            }
        }
        // The verifier's evidence: the seeded file, or the Open-Meteo answer it points to.
        var expectedByHour: [Int: Double] = [:]
        var evidence: [String: Any]?
        if report.evidenceUri.hasPrefix("data/") {
            evidence = await json(report.evidenceUri)
        }
        if evidence == nil {
            evidence = await json("data/solar/\(kstDay).evidence.json")
        }
        if let evidence, let rows = evidence["hourly"] as? [[String: Any]] {
            let site = evidence["site"] as? [String: Any]
            let capacity = (site?["capacityKw"] as? NSNumber)?.doubleValue ?? 500
            let ratio = (site?["performanceRatio"] as? NSNumber)?.doubleValue ?? 0.8
            for row in rows {
                if let h = hourOf(row["time"] as? String ?? ""), let w = (row["wattsPerM2"] as? NSNumber)?.doubleValue {
                    expectedByHour[h] = capacity * w / 1000 * ratio
                }
            }
        } else if let url = await irradianceURL(),
                  let (raw, _) = try? await URLSession.shared.data(from: url),
                  let body = (try? JSONSerialization.jsonObject(with: raw)) as? [String: Any],
                  let hourly = body["hourly"] as? [String: Any],
                  let times = hourly["time"] as? [String],
                  let watts = hourly["shortwave_radiation"] as? [NSNumber] {
            let site = (await json("data/solar/asset.json"))?["site"] as? [String: Any]
            let capacity = (site?["capacityKw"] as? NSNumber)?.doubleValue ?? 500
            let ratio = (site?["performanceRatio"] as? NSNumber)?.doubleValue ?? 0.8
            for (t, w) in zip(times, watts) {
                if let h = hourOf(t) { expectedByHour[h] = capacity * w.doubleValue / 1000 * ratio }
            }
        }
        if let simFactor {
            for (h, kwh) in expectedByHour { meterByHour[h] = kwh * simFactor }
        }
        guard !meterByHour.isEmpty, !expectedByHour.isEmpty else { return nil }
        let lit = (0..<24).filter { (meterByHour[$0] ?? 0) > 0.05 || (expectedByHour[$0] ?? 0) > 0.05 }
        guard let first = lit.first, let last = lit.last else { return nil }
        let hours = (max(0, first - 1)...min(23, last + 1)).map {
            SolarHour(hour: $0, expectedKwh: expectedByHour[$0] ?? 0, meterKwh: meterByHour[$0] ?? 0)
        }
        return .solar(hours)
    }

    /// The Open-Meteo request the verifier used, or the same request built from the site.
    private func irradianceURL() async -> URL? {
        if report.evidenceUri.hasPrefix("https://") { return URL(string: report.evidenceUri) }
        guard report.dataUri.hasPrefix("sim:solar:"),
              let site = (await json("data/solar/asset.json"))?["site"] as? [String: Any],
              let lat = (site["latitude"] as? NSNumber)?.doubleValue,
              let lon = (site["longitude"] as? NSNumber)?.doubleValue else { return nil }
        let day = kstDay
        return URL(string: "https://api.open-meteo.com/v1/forecast?latitude=\(lat)&longitude=\(lon)&start_date=\(day)&end_date=\(day)&hourly=shortwave_radiation&timezone=Asia%2FSeoul")
    }

    private func loadShip() async -> SceneData? {
        guard report.dataUri.hasPrefix("data/"), let file = await json(report.dataUri),
              let leg = file["leg"] as? [String: Any] else { return nil }
        let evidenceUri = report.evidenceUri.hasPrefix("data/") ? report.evidenceUri
            : report.dataUri.replacingOccurrences(of: ".report.json", with: ".evidence.json")
        let evidence = await json(evidenceUri)
        let profile = evidence?["profile"] as? [String: Any]
        let num = { (any: Any?) in (any as? NSNumber)?.doubleValue ?? 0 }
        let baseline = num(file["baselineFuelKg"])
        let reported = num(leg["reportedFuelKg"])
        guard baseline > 0, reported > 0 else { return nil }
        return .ship(ShipLegData(
            from: leg["from"] as? String ?? "",
            to: leg["to"] as? String ?? "",
            distanceNm: num(leg["distanceNm"]),
            speedKnots: num(leg["averageSpeedKnots"]),
            baselineKg: baseline,
            reportedKg: reported,
            contractedRate: profile.map { num($0["contractedSavingRate"]) } ?? 0.08
        ))
    }
}

/// Lays out children left to right, wrapping to new lines.
struct FlowLayout: Layout {
    var spacing: CGFloat = 6
    var lineSpacing: CGFloat = 6

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, lineHeight: CGFloat = 0, widest: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > 0 && x + size.width > width {
                y += lineHeight + lineSpacing
                x = 0
                lineHeight = 0
            }
            x += size.width + spacing
            widest = max(widest, x - spacing)
            lineHeight = max(lineHeight, size.height)
        }
        return CGSize(width: min(widest, width), height: y + lineHeight)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX, y = bounds.minY, lineHeight: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > bounds.minX && x + size.width > bounds.maxX {
                y += lineHeight + lineSpacing
                x = bounds.minX
                lineHeight = 0
            }
            view.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
            x += size.width + spacing
            lineHeight = max(lineHeight, size.height)
        }
    }
}
