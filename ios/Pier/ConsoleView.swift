import SwiftUI

/// Controls of the other participants: registrar, data collector, verifier, issuer, operator.
///
/// In production these are separate organisations with their own keys. Here
/// they are demo keys behind the account server, so one person can run the
/// whole cycle and watch the investor side react.
struct ConsoleView: View {
    @EnvironmentObject private var store: Store

    var body: some View {
        Group {
            if let state = store.state, let asset = state.assets.first(where: { $0.id == store.consoleAssetId }) ?? state.assets.first {
                Screen {
                    Text("실제 서비스에서는 기관마다 따로 하는 일을 여기서 직접 실행해 볼 수 있어요.")
                        .font(.system(size: 13))
                        .foregroundStyle(Palette.dim)
                        .padding(.horizontal, 4)

                    Menu {
                        ForEach(state.assets) { item in
                            Button("\(item.name) · \(Fmt.stage(item.stage))") { store.consoleAssetId = item.id }
                        }
                    } label: {
                        HStack(spacing: 10) {
                            Thumb(asset: asset, size: 32)
                            Text(asset.name)
                                .font(.system(size: 16, weight: .semibold))
                                .foregroundStyle(Palette.ink)
                                .lineLimit(1)
                                .accessibilityIdentifier("console-asset-name")
                            Spacer()
                            StageChip(asset: asset, withTime: false)
                            Image(systemName: "chevron.up.chevron.down")
                                .font(.system(size: 12, weight: .semibold))
                                .foregroundStyle(Palette.dim)
                        }
                        .padding(14)
                        .background(Palette.surface, in: .rect(cornerRadius: 18))
                    }

                    .accessibilityIdentifier("console-asset-menu")

                    FlowCard(asset: asset)
                    RegistrarCard(asset: asset)
                    ReporterCard(asset: asset)
                    VerifierCard(asset: asset)
                    IssuerCard(asset: asset) { created in store.consoleAssetId = created }
                    OperatorCard(asset: asset, accounts: state.accounts, holders: store.holders(asset.id))

                    SectionHeader(title: "기록")
                    let items = state.activity.filter { $0.assetAddress == nil || $0.assetAddress == asset.address }
                    Card(padding: 16) {
                        if items.isEmpty {
                            Text("아직 기록이 없어요.")
                                .font(Typo.label)
                                .foregroundStyle(Palette.dim)
                        }
                        ForEach(items.prefix(12)) { item in
                            ActivityRow(item: item)
                        }
                    }
                }
            } else {
                LoadingOrError()
            }
        }
        .navigationTitle("데모 콘솔")
        .navigationBarTitleDisplayMode(.inline)
    }
}

private struct FlowCard: View {
    var asset: Asset

    var body: some View {
        if asset.isIssued {
            reportFlow
        } else {
            issuanceFlow
        }
    }

    private var issuanceFlow: some View {
        let stage = asset.stage
        return Card(padding: 16) {
            HStack(spacing: 8) {
                self.stage("서류", "\(asset.docs.count)건", tone: Palette.sub, active: false)
                arrow
                self.stage("심사", stage == .review ? "대기" : "승인", tone: Palette.brand, active: stage == .review)
                arrow
                self.stage("청약", Fmt.units(asset.unitsRequested), tone: Palette.brand, active: stage == .offering)
                arrow
                self.stage("배정", stage == .cancelled ? "취소" : stage == .closing ? "대기" : "마감 후",
                           tone: stage == .cancelled ? Palette.bad : Palette.warn,
                           active: stage == .closing || stage == .cancelled)
            }
        }
    }

    private var reportFlow: some View {
        let paid = asset.settledReports.reduce(0) { $0 + $1.investorAmount }
        return Card(padding: 16) {
            HStack(spacing: 8) {
                stage("제출", "\(asset.reports.count)건", tone: Palette.sub, active: false)
                arrow
                stage("대조", asset.waiting.flagged > 0 ? "보류 \(asset.waiting.flagged)" : "대기 \(asset.waiting.submitted)",
                      tone: asset.waiting.flagged > 0 ? Palette.warn : Palette.brand,
                      active: asset.waiting.submitted > 0 || asset.waiting.flagged > 0)
                arrow
                stage("정산", "대기 \(asset.waiting.verified)", tone: Palette.brand, active: asset.waiting.verified > 0)
                arrow
                stage("배당", Fmt.compactWon(paid), tone: Palette.up, active: false)
            }
        }
    }

    private var arrow: some View {
        Image(systemName: "chevron.right")
            .font(.system(size: 10, weight: .bold))
            .foregroundStyle(Palette.dim.opacity(0.6))
    }

    private func stage(_ title: String, _ figure: String, tone: Color, active: Bool) -> some View {
        VStack(spacing: 4) {
            Text(title)
                .font(.system(size: 12))
                .foregroundStyle(Palette.dim)
            Text(figure)
                .font(.system(size: 14, weight: .bold))
                .monospacedDigit()
                .foregroundStyle(active ? tone : Palette.ink)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .contentTransition(.numericText())
        }
        .frame(maxWidth: .infinity)
    }
}

private struct PartyCard<Content: View>: View {
    var icon: String
    var title: String
    var subtitle: String
    @ViewBuilder var content: () -> Content

    var body: some View {
        Card(padding: 18) {
            HStack(spacing: 12) {
                Image(systemName: icon)
                    .font(.system(size: 16))
                    .foregroundStyle(Palette.brand)
                    .frame(width: 38, height: 38)
                    .background(Palette.brandSoft, in: .circle)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .font(Typo.heading)
                        .foregroundStyle(Palette.ink)
                    Text(subtitle)
                        .font(Typo.caption)
                        .foregroundStyle(Palette.dim)
                }
            }
            .padding(.bottom, 12)
            content()
        }
    }
}

private struct TaskRow<Trailing: View>: View {
    var title: String
    var detail: String
    var warn = false
    @ViewBuilder var trailing: () -> Trailing

    var body: some View {
        HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(warn ? Palette.warn : Palette.ink)
                Text(detail)
                    .font(Typo.caption)
                    .monospacedDigit()
                    .foregroundStyle(Palette.dim)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 6)
            trailing()
        }
        .padding(12)
        .background(warn ? Palette.warnSoft : Palette.sunken, in: .rect(cornerRadius: 14))
        .padding(.bottom, 8)
    }
}

private struct Footnote: View {
    var text: String

    var body: some View {
        Text(text)
            .font(.system(size: 12))
            .foregroundStyle(Palette.dim)
            .lineSpacing(2)
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// The registrar's part in the demo: reviews filings, closes offerings and
/// registers the issuance, and checks token supply against the register.
private struct RegistrarCard: View {
    @EnvironmentObject private var store: Store
    var asset: Asset

    var body: some View {
        let stage = asset.stage
        PartyCard(icon: "building.columns.circle", title: "전자등록기관", subtitle: "발행 심사, 배정·발행 등록, 총량 대사") {
            switch stage {
            case .review:
                TaskRow(title: "발행 심사",
                        detail: "서류 \(asset.docs.count)건 · 모집 \(Fmt.units(asset.totalUnits)) · 최소 \(Fmt.units(asset.minUnits)) · 청약 마감 \(Fmt.deadline(asset.offeringEnd))") {
                    AsyncButton {
                        await store.act("process/approve", ["assetId": asset.id])
                    } label: {
                        Text("발행 심사 승인")
                    }
                    .buttonStyle(PillButtonStyle(kind: .brand))
                }
                Footnote(text: "증권신고서와 실사 보고서의 해시가 등록돼 있어야 승인할 수 있어요. 승인하면 발행 총량이 정해지고 청약 기간이 열립니다.")
            case .upcoming, .offering, .closing:
                let ended = Wall.now >= asset.offeringEnd
                TaskRow(title: "청약 마감·배정",
                        detail: "\(asset.subscriberCount)명 \(Fmt.units(asset.unitsRequested)) 청약 / 모집 \(Fmt.units(asset.totalUnits)) · 최소 \(Fmt.units(asset.minUnits))\n\(ended ? "청약 기간이 끝났어요" : "마감까지 \(Fmt.timeLeft(asset.offeringEnd)) · \(Fmt.deadline(asset.offeringEnd))")") {
                    AsyncButton {
                        await store.act("process/finalize", ["assetId": asset.id])
                    } label: {
                        Text("청약 마감·배정")
                    }
                    .buttonStyle(PillButtonStyle(kind: .brand))
                    .disabled(!ended)
                    .accessibilityIdentifier("console-finalize")
                }
                Footnote(text: "마감 때 최소 모집에 못 미치면 발행이 취소되고 전액 환불돼요. 넘으면 청약 수량대로, 모집 수량을 넘었으면 비례해 나눠 배정하고 남는 청약금을 돌려줍니다.")
            case .operating, .redeemed:
                TaskRow(title: "총량 대사",
                        detail: "장부 \(Fmt.units(asset.outstanding)) · 토큰 \(asset.mintSupply.map(Fmt.units) ?? "읽지 못함") · 마지막 \(asset.supplyCheckedAt > 0 ? Fmt.clock(asset.supplyCheckedAt) : "없음")") {
                    AsyncButton {
                        await store.act("process/attest", ["assetId": asset.id])
                    } label: {
                        Text("총량 대사")
                    }
                    .buttonStyle(PillButtonStyle(kind: .brand))
                }
                Footnote(text: "체인 위 토큰 수량과 장부의 발행 수량이 같을 때만 기록돼요. 다르면 프로그램이 거부합니다.")
            case .cancelled:
                TaskRow(title: "청약금 환불", detail: "최소 모집 \(Fmt.units(asset.minUnits)) 미달로 발행 취소") {
                    AsyncButton {
                        await store.act("process/finalize", ["assetId": asset.id])
                    } label: {
                        Text("남은 환불 처리")
                    }
                    .buttonStyle(PillButtonStyle(kind: .soft))
                }
            }
            if stage != .operating && stage != .redeemed {
                NavigationLink(value: AssetRoute(id: asset.id)) {
                    HStack(spacing: 4) {
                        Text("투자자 화면에서 보기")
                        Image(systemName: "chevron.right").font(.system(size: 11, weight: .semibold))
                    }
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(Palette.brand)
                }
                .buttonStyle(.plain)
                .padding(.top, 10)
                .accessibilityIdentifier("console-open-product")
            }
        }
    }
}

/// Shown on the report cards until the product is issued.
private struct NotIssuedNote: View {
    var body: some View {
        Footnote(text: "발행이 끝나 운용 중인 상품만 실적을 다뤄요.")
            .padding(.bottom, 4)
    }
}

private struct ReporterCard: View {
    @EnvironmentObject private var store: Store
    var asset: Asset

    var body: some View {
        PartyCard(icon: "gauge.with.dots.needle.50percent", title: "데이터 수집기", subtitle: "설비 실적을 기간별로 제출") {
            if !asset.isOperating { NotIssuedNote() }
            HStack(spacing: 8) {
                AsyncButton {
                    await store.act("process/submit", ["assetId": asset.id, "inflate": false])
                } label: {
                    Text("다음 실적 제출")
                }
                .buttonStyle(PillButtonStyle(kind: .brand))
                AsyncButton {
                    await store.act("process/submit", ["assetId": asset.id, "inflate": true])
                } label: {
                    Text("부풀린 실적 제출")
                }
                .buttonStyle(PillButtonStyle(kind: .soft))
            }
            .disabled(!asset.isOperating)
            .padding(.bottom, 8)
            AsyncButton {
                // Changing the figure after the meter signed it: the program must refuse.
                let result = await store.request("process/submit", ["assetId": asset.id, "tamper": true])
                if result.ok {
                    store.show(result.text ?? "제출됐습니다", isError: true)
                } else {
                    store.show("예상대로 거부됨: \(result.error ?? "")", isError: false, isWarning: true)
                }
            } label: {
                Text("값 바꿔 제출 (서명 후 변조)")
            }
            .buttonStyle(PillButtonStyle(kind: .danger))
            .disabled(!asset.isOperating)
            .accessibilityIdentifier("console-tamper")
            .padding(.bottom, 10)
            Footnote(text: "계량기\(asset.shortMeter.isEmpty ? "" : "(\(asset.shortMeter))")가 서명한 값만 받아요. 원본 자료의 해시도 함께 기록돼요. 부풀린 값은 계량기가 서명했어도 다음 단계 대조에서 걸리고, 서명 뒤에 값을 바꾸면 제출부터 거부됩니다. 아직 끝나지 않은 기간이나 이미 낸 기간도 받지 않아요.")
        }
    }
}

private struct VerifierCard: View {
    @EnvironmentObject private var store: Store
    var asset: Asset

    var body: some View {
        let waiting = asset.reports.filter { $0.status == ReportStatus.submitted }
        let flagged = asset.reports.filter { $0.status == ReportStatus.flagged }
        PartyCard(icon: "checkmark.seal", title: "검증기관 \(asset.verifiers.isEmpty ? "" : asset.verifiers.map { String($0.suffix(1)) }.joined(separator: "·"))",
                  subtitle: "\(max(asset.verifiers.count, 1))곳 중 \(asset.quorum)곳이 독립 자료로 기준값을 내야 통과") {
            if waiting.isEmpty && flagged.isEmpty {
                Footnote(text: "대조를 기다리는 실적이 없어요.")
                    .padding(.bottom, 8)
            }
            ForEach(waiting) { report in
                TaskRow(title: Fmt.period(report.start, report.end),
                        detail: "보고 \(Fmt.metric(report.metric, unit: asset.metricUnit)) · 계량기 서명 \(report.meterSigned ? "확인" : "없음") · 대조 \(report.attestations.count)/\(asset.quorum)") {
                    AsyncButton {
                        await store.act("process/verify", ["assetId": asset.id, "index": report.index])
                    } label: {
                        Text("대조")
                    }
                    .buttonStyle(PillButtonStyle(kind: .brand))
                }
            }
            ForEach(flagged) { report in
                TaskRow(
                    title: "\(Fmt.period(report.start, report.end)) 보류",
                    detail: "보고 \(Fmt.metric(report.metric, unit: asset.metricUnit)) · 기준 \(Fmt.metric(report.reference, unit: asset.metricUnit)) · 편차 \(Fmt.percent(bps: report.deviationBps))",
                    warn: true
                ) {
                    VStack(spacing: 6) {
                        AsyncButton {
                            await store.act("process/resolve", ["assetId": asset.id, "index": report.index, "approve": true])
                        } label: {
                            Text("고쳐 승인")
                        }
                        .buttonStyle(PillButtonStyle(kind: .brand))
                        AsyncButton {
                            await store.act("process/resolve", ["assetId": asset.id, "index": report.index, "approve": false])
                        } label: {
                            Text("반려")
                        }
                        .buttonStyle(PillButtonStyle(kind: .danger))
                    }
                }
            }
            Footnote(text: "대조를 누르면 검증기관 A·B가 각자 기준값을 내고, \(asset.quorum)곳이 모이면 중앙값으로 편차를 계산해요. 편차가 \(Fmt.percent(bps: asset.toleranceBps))를 넘으면 정산이 막히고, 고쳐 승인이나 반려도 \(asset.quorum)곳이 함께 서명해야 해요.")
        }
    }
}

private struct IssuerCard: View {
    @EnvironmentObject private var store: Store
    var asset: Asset
    var onCreated: (Int) -> Void = { _ in }
    @State private var showingNew = false

    var body: some View {
        let ready = asset.reports.filter { $0.status == ReportStatus.verified }
        PartyCard(icon: "building.columns", title: "발행인", subtitle: "통과한 기간의 수익을 정산") {
            if ready.isEmpty {
                Footnote(text: asset.isOperating ? "정산을 기다리는 기간이 없어요." : "발행이 끝나면 통과한 기간의 수익을 정산해요.")
                    .padding(.bottom, 8)
            }
            ForEach(ready) { report in
                TaskRow(title: Fmt.period(report.start, report.end), detail: "수익 \(Fmt.won(report.revenue))") {
                    AsyncButton {
                        await store.act("process/settle", ["assetId": asset.id, "index": report.index])
                    } label: {
                        Text("정산")
                    }
                    .buttonStyle(PillButtonStyle(kind: .brand))
                }
            }
            Footnote(text: "통과하지 못한 기간은 정산할 수 없어요. 데모에서는 판매 대금이 들어온 것으로 보고 테스트 원화를 채웁니다.")
            if asset.isIssued {
                Hairline().padding(.vertical, 12)
                MaturityControls(asset: asset)
            }
            Button {
                showingNew = true
            } label: {
                Label("새 상품 등록", systemImage: "plus")
            }
            .buttonStyle(PillButtonStyle(kind: .soft))
            .padding(.top, 12)
            .accessibilityIdentifier("console-new-asset")
        }
        .sheet(isPresented: $showingNew) {
            NewAssetSheet(onCreated: onCreated)
                .presentationDetents([.large])
        }
    }
}

/// Redemption at maturity, then retiring the units.
private struct MaturityControls: View {
    @EnvironmentObject private var store: Store
    var asset: Asset
    @State private var perUnit = 5_000

    var body: some View {
        if asset.isRedeemed {
            TaskRow(title: "수익권 소각",
                    detail: "상환 \(Fmt.won(asset.redemptionAmount)) · 소각 \(Fmt.units(asset.unitsRetired)) · 남은 \(Fmt.units(asset.outstanding))") {
                AsyncButton {
                    await store.act("process/retire", ["assetId": asset.id])
                } label: {
                    Text("수익권 소각")
                }
                .buttonStyle(PillButtonStyle(kind: .brand))
                .disabled(asset.outstanding == 0)
                .accessibilityIdentifier("console-retire")
            }
            Footnote(text: "소각해도 그때까지 쌓인 배당과 상환금은 받을 수 있어요. 누구나 실행할 수 있습니다.")
        } else {
            let matured = asset.maturityAt > 0 && Wall.now >= asset.maturityAt
            Text("만기 상환")
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(Palette.ink)
            Picker("좌당 상환액", selection: $perUnit) {
                ForEach([1_000, 5_000, 10_000], id: \.self) { Text("좌당 \(Fmt.won($0))").tag($0) }
            }
            .pickerStyle(.segmented)
            .padding(.vertical, 8)
            TaskRow(title: "\(Fmt.won(perUnit * asset.outstanding)) 상환",
                    detail: matured
                        ? "만기가 지났어요 · \(Fmt.units(asset.outstanding))에 배분"
                        : "만기 \(Fmt.fullDay(asset.maturityAt)) · \(Fmt.timeLeft(asset.maturityAt))") {
                AsyncButton {
                    await store.act("process/redeem", ["assetId": asset.id, "amount": perUnit * asset.outstanding])
                } label: {
                    Text("만기 상환")
                }
                .buttonStyle(PillButtonStyle(kind: .brand))
                .disabled(!matured)
                .accessibilityIdentifier("console-redeem")
            }
            Footnote(text: "만기가 되면 설비의 남은 가치 같은 최종 금액을 보유 좌수대로 나눠요. 그 뒤로는 실적 제출과 거래가 닫힙니다.")
        }
    }
}

private struct NewAssetSheet: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    var onCreated: (Int) -> Void = { _ in }
    @State private var templateId = 0
    @State private var name = ""
    @State private var totalUnits = 36_000
    @State private var minutes = 3
    @State private var maturityMinutes = 10

    private let periods: [(String, Int)] = [("3분(데모)", 3), ("1일", 1_440), ("7일", 10_080)]
    private let maturities: [(String, Int)] = [("마감 10분 뒤", 10), ("20년", 10_512_000)]

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("유형", selection: $templateId) {
                        ForEach(store.templates) { Text($0.label).tag($0.id) }
                    }
                    .pickerStyle(.segmented)
                    TextField("상품 이름", text: $name)
                    Stepper(value: $totalUnits, in: 1_000...1_000_000, step: 1_000) {
                        HStack {
                            Text("모집 좌수")
                            Spacer()
                            Text(Fmt.units(totalUnits)).monospacedDigit()
                        }
                    }
                    HStack {
                        Text("최소 모집")
                        Spacer()
                        Text("\(Fmt.units(totalUnits * 6 / 10)) (60%)")
                            .monospacedDigit()
                            .foregroundStyle(Palette.dim)
                    }
                } footer: {
                    Text("1좌 10,000원. 발행, 보유 자격, 배당 계산은 모든 상품이 같은 규칙을 쓰고, 실적을 무엇으로 대조하느냐만 유형마다 달라요.")
                }
                Section {
                    Picker("청약 기간", selection: $minutes) {
                        ForEach(periods, id: \.1) { Text($0.0).tag($0.1) }
                    }
                    .pickerStyle(.segmented)
                    .accessibilityIdentifier("new-asset-period")
                    Picker("만기", selection: $maturityMinutes) {
                        ForEach(maturities, id: \.1) { Text($0.0).tag($0.1) }
                    }
                    .pickerStyle(.segmented)
                    .accessibilityIdentifier("new-asset-maturity")
                } header: {
                    Text("청약 기간 · 만기")
                } footer: {
                    Text("만기를 짧게 잡으면 상환과 소각까지 바로 볼 수 있어요. 등록하면 증권신고서, 투자설명서, 실사 보고서, 계약서의 해시가 함께 기록되고 전자등록기관의 발행 심사를 기다려요. 승인되면 정한 기간 동안 청약을 받고, 마감 때 배정해 발행합니다. 3분 데모는 혼자서도 마감까지 볼 수 있게 1,000좌로 잡아요.")
                }
                Section {
                    AsyncButton {
                        let title = name.trimmingCharacters(in: .whitespaces)
                        let ok = await store.act("process/new-asset", ["template": templateId, "name": title, "totalUnits": totalUnits, "minutes": minutes, "maturityMinutes": maturityMinutes])
                        if ok {
                            if let created = store.state?.assets.last(where: { $0.name == title }) { onCreated(created.id) }
                            dismiss()
                        }
                    } label: {
                        Text("서류 등록하고 수익권 토큰 만들기").frame(maxWidth: .infinity)
                    }
                    .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty)
                    .accessibilityIdentifier("new-asset-submit")
                }
            }
            .navigationTitle("새 상품 등록")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("닫기") { dismiss() }
                }
            }
            .task {
                await store.loadTemplates()
                applyTemplate()
            }
            .onChange(of: templateId) { applyTemplate() }
            .onChange(of: minutes) { _, value in
                guard let template = store.templates.first(where: { $0.id == templateId }) else { return }
                totalUnits = value == 3 ? 1_000 : template.totalUnits
                maturityMinutes = value == 3 ? 10 : 10_512_000
            }
        }
    }

    private func applyTemplate() {
        guard let template = store.templates.first(where: { $0.id == templateId }) else { return }
        // Numbered, so a demo product never shares a name with one already on chain.
        let next = (store.state?.assets.map(\.id).max() ?? -1) + 2
        name = "\(template.label) 데모 \(next)호"
        totalUnits = minutes == 3 ? 1_000 : template.totalUnits
    }
}

private struct OperatorCard: View {
    @EnvironmentObject private var store: Store
    var asset: Asset
    var accounts: [AccountInfo]
    var holders: [Holder]
    @State private var from = ""
    @State private var to = "investorC"
    @State private var units = 10
    @State private var restrictTarget = ""
    @State private var restrictUnits = 100

    var body: some View {
        let source = holders.contains { $0.id == from } ? from : (holders.first?.id ?? "")
        let restricted = holders.contains { $0.id == restrictTarget } ? restrictTarget : (holders.first?.id ?? "")
        PartyCard(icon: "person.badge.shield.checkmark", title: "플랫폼 운영자", subtitle: "누가 보유할 수 있는지 관리") {
            ForEach(accounts) { account in
                HStack {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(account.label)
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(Palette.ink)
                        Text(account.status)
                            .font(Typo.caption)
                            .foregroundStyle(account.approved == true ? Palette.dim : Palette.warn)
                    }
                    Spacer()
                    Menu {
                        Button("일반투자자로 승인") { set(account.id, approved: true, professional: false) }
                        Button("전문투자자로 승인") { set(account.id, approved: true, professional: true) }
                        Button("자격 해제", role: .destructive) { set(account.id, approved: false, professional: account.professional ?? false) }
                    } label: {
                        Text("변경")
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundStyle(Palette.ink)
                            .padding(.horizontal, 14)
                            .frame(minHeight: 34)
                            .background(Palette.sunken, in: .capsule)
                    }
                }
                .padding(.vertical, 5)
            }
            Hairline().padding(.vertical, 12)
            Text("강제 이전")
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(Palette.ink)
            Footnote(text: "법원 명령이나 키 분실처럼 보유자 서명 없이 옮겨야 할 때만 써요. 사유의 해시가 함께 기록됩니다.")
                .padding(.top, 2)
            HStack {
                Text("보내는 계좌").font(.system(size: 14)).foregroundStyle(Palette.sub)
                Spacer()
                Picker("보내는 계좌", selection: Binding(get: { source }, set: { from = $0 })) {
                    ForEach(holders) { Text("\($0.label) · \(Fmt.units($0.units))").tag($0.id) }
                }
                .labelsHidden()
                .tint(Palette.ink)
            }
            .padding(.top, 8)
            HStack {
                Text("받는 계좌").font(.system(size: 14)).foregroundStyle(Palette.sub)
                Spacer()
                Picker("받는 계좌", selection: $to) {
                    ForEach(accounts) { Text($0.label).tag($0.id) }
                }
                .labelsHidden()
                .tint(Palette.ink)
            }
            HStack {
                Stepper(value: $units, in: 10...100_000, step: 10) {
                    Text(Fmt.units(units))
                        .font(.system(size: 15, weight: .semibold))
                        .monospacedDigit()
                        .foregroundStyle(Palette.ink)
                }
            }
            AsyncButton {
                await store.act("process/force", ["assetId": asset.id, "from": source, "to": to, "units": units])
            } label: {
                Text("강제 이전 실행")
            }
            .buttonStyle(PillButtonStyle(kind: .danger))
            .disabled(source.isEmpty || source == to)
            .padding(.top, 8)

            Hairline().padding(.vertical, 12)
            Text("처분제한")
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(Palette.ink)
            Footnote(text: "질권 설정이나 압류처럼 처분이 제한된 수량은 배당은 계속 쌓이지만 옮길 수 없어요. 사유의 해시가 함께 기록됩니다.")
                .padding(.top, 2)
            HStack {
                Text("대상 계좌").font(.system(size: 14)).foregroundStyle(Palette.sub)
                Spacer()
                Picker("대상 계좌", selection: Binding(get: { restricted }, set: { restrictTarget = $0 })) {
                    ForEach(holders) { Text("\($0.label) · \(Fmt.units($0.units))").tag($0.id) }
                }
                .labelsHidden()
                .tint(Palette.ink)
            }
            .padding(.top, 8)
            Stepper(value: $restrictUnits, in: 10...100_000, step: 10) {
                Text(Fmt.units(restrictUnits))
                    .font(.system(size: 15, weight: .semibold))
                    .monospacedDigit()
                    .foregroundStyle(Palette.ink)
            }
            HStack(spacing: 8) {
                AsyncButton {
                    await store.act("process/restrict", ["assetId": asset.id, "account": restricted, "units": restrictUnits])
                } label: {
                    Text("처분제한 등록")
                }
                .buttonStyle(PillButtonStyle(kind: .danger))
                AsyncButton {
                    await store.act("process/restrict", ["assetId": asset.id, "account": restricted, "units": 0])
                } label: {
                    Text("해제")
                }
                .buttonStyle(PillButtonStyle(kind: .soft))
            }
            .disabled(restricted.isEmpty || !asset.isOperating)
            .padding(.top, 8)
        }
    }

    private func set(_ account: String, approved: Bool, professional: Bool) {
        Task {
            await store.act("process/investor", ["account": account, "approved": approved, "professional": professional])
        }
    }
}
