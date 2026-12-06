import SwiftUI

/// What happens around an asset, and the controls of the other participants.
///
/// In production these are separate organisations with their own keys. Here
/// they are demo keys behind the account server, so one person can run the
/// whole cycle and watch the investor side react.
struct ProcessView: View {
    @EnvironmentObject private var store: Store
    @State private var selectedId: Int?

    var body: some View {
        Group {
            if let state = store.state, let asset = state.assets.first(where: { $0.id == selectedId }) ?? state.assets.first {
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        Picker("자산", selection: Binding(get: { asset.id }, set: { selectedId = $0 })) {
                            ForEach(state.assets) { Text($0.name).tag($0.id) }
                        }
                        .pickerStyle(.menu)
                        .buttonStyle(.glass)

                        FlowGrid(asset: asset)

                        ReporterCard(asset: asset)
                        VerifierCard(asset: asset)
                        IssuerCard(asset: asset)
                        OperatorCard(asset: asset, accounts: state.accounts, holders: store.holders(asset.id))

                        SectionTitle(title: "기록")
                        let items = state.activity.filter { $0.assetAddress == nil || $0.assetAddress == asset.address }
                        VStack(alignment: .leading, spacing: 0) {
                            if items.isEmpty {
                                Text("아직 기록이 없습니다.")
                                    .font(.subheadline)
                                    .foregroundStyle(Palette.dim)
                            }
                            ForEach(items.prefix(12)) { item in
                                ActivityRow(item: item)
                                if item.id != items.prefix(12).last?.id {
                                    Divider().overlay(Palette.hairline)
                                }
                            }
                        }
                        .glassCard(padding: 16)
                    }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 24)
                }
                .refreshable { await store.refresh() }
            } else {
                LoadingOrError()
            }
        }
        .seaScreen()
        .navigationTitle("진행 과정")
    }
}

private struct FlowGrid: View {
    var asset: Asset

    var body: some View {
        let paid = asset.settledReports.reduce(0) { $0 + $1.investorAmount }
        let columns = [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)]
        GlassEffectContainer(spacing: 12) {
            LazyVGrid(columns: columns, spacing: 12) {
                stage(1, "데이터 수집기", "실적 제출", "\(asset.reports.count)건", "누적", tint: nil)
                stage(2, "검증기관", "독립 자료와 대조", "\(asset.waiting.submitted)건",
                      asset.waiting.flagged > 0 ? "대기 · 보류 \(asset.waiting.flagged)건" : "대기",
                      tint: asset.waiting.flagged > 0 ? Palette.warn : asset.waiting.submitted > 0 ? Palette.mint : nil)
                stage(3, "발행인", "수익 정산", "\(asset.waiting.verified)건", "대기",
                      tint: asset.waiting.verified > 0 ? Palette.mint : nil)
                stage(4, "투자자", "배당", Fmt.won(paid), "\(asset.settledReports.count)건 누적", tint: nil)
            }
        }
    }

    private func stage(_ number: Int, _ who: String, _ what: String, _ figure: String, _ note: String, tint: Color?) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("\(number)")
                .font(.caption2)
                .foregroundStyle(Palette.faint)
            Text(who).font(.subheadline.weight(.semibold))
            Text(what)
                .font(.caption2)
                .foregroundStyle(Palette.dim)
            Text(figure)
                .font(.system(size: 20, weight: .bold, design: .rounded))
                .monospacedDigit()
                .contentTransition(.numericText())
                .padding(.top, 6)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            Text(note)
                .font(.caption2)
                .foregroundStyle(tint ?? Palette.dim)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .glassEffect(tint.map { .regular.tint($0.opacity(0.22)) } ?? .regular, in: .rect(cornerRadius: 22))
    }
}

private struct PartyCard<Content: View>: View {
    var title: String
    var subtitle: String
    @ViewBuilder var content: () -> Content

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.headline)
                Text(subtitle)
                    .font(.caption)
                    .foregroundStyle(Palette.dim)
            }
            content()
        }
        .glassCard()
    }
}

private struct ReporterCard: View {
    @EnvironmentObject private var store: Store
    var asset: Asset

    var body: some View {
        PartyCard(title: "데이터 수집기", subtitle: "설비 실적을 기간별로 제출") {
            HStack(spacing: 10) {
                AsyncButton {
                    await store.act("process/submit", ["assetId": asset.id, "inflate": false])
                } label: {
                    Text("다음 실적 제출").font(.subheadline.weight(.semibold))
                }
                .buttonStyle(.glassProminent)
                AsyncButton {
                    await store.act("process/submit", ["assetId": asset.id, "inflate": true])
                } label: {
                    Text("부풀린 실적 제출").font(.subheadline.weight(.semibold))
                }
                .buttonStyle(.glass)
            }
            Text("원본 자료의 해시가 함께 기록됩니다. 부풀린 값을 넣으면 다음 단계에서 어떻게 걸리는지 볼 수 있습니다.")
                .font(.caption2)
                .foregroundStyle(Palette.dim)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

private struct VerifierCard: View {
    @EnvironmentObject private var store: Store
    var asset: Asset

    var body: some View {
        let waiting = asset.reports.filter { $0.status == ReportStatus.submitted }
        let flagged = asset.reports.filter { $0.status == ReportStatus.flagged }
        PartyCard(title: "검증기관", subtitle: "독립 자료로 계산한 기준값과 대조") {
            if waiting.isEmpty && flagged.isEmpty {
                Text("대조를 기다리는 실적이 없습니다.")
                    .font(.footnote)
                    .foregroundStyle(Palette.dim)
            }
            ForEach(waiting) { report in
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(Fmt.period(report.start, report.end)).font(.subheadline.weight(.medium))
                        Text("보고 \(Fmt.metric(report.metric, unit: asset.metricUnit))")
                            .font(.caption)
                            .foregroundStyle(Palette.dim)
                    }
                    Spacer()
                    AsyncButton {
                        await store.act("process/verify", ["assetId": asset.id, "index": report.index])
                    } label: {
                        Text("대조").font(.subheadline.weight(.semibold))
                    }
                    .buttonStyle(.glassProminent)
                }
            }
            ForEach(flagged) { report in
                VStack(alignment: .leading, spacing: 8) {
                    Text("\(Fmt.period(report.start, report.end)) 보류")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Palette.warn)
                    Text("보고 \(Fmt.metric(report.metric, unit: asset.metricUnit)) · 기준 \(Fmt.metric(report.reference, unit: asset.metricUnit)) · 편차 \(Fmt.percent(bps: report.deviationBps))")
                        .font(.caption)
                        .foregroundStyle(Palette.dim)
                    HStack(spacing: 10) {
                        AsyncButton {
                            await store.act("process/resolve", ["assetId": asset.id, "index": report.index, "approve": true])
                        } label: {
                            Text("고쳐 승인").font(.subheadline.weight(.semibold))
                        }
                        .buttonStyle(.glassProminent)
                        AsyncButton {
                            await store.act("process/resolve", ["assetId": asset.id, "index": report.index, "approve": false])
                        } label: {
                            Text("반려").font(.subheadline.weight(.semibold))
                        }
                        .buttonStyle(.glass)
                        .tint(Palette.bad)
                    }
                }
            }
            Text("편차가 \(Fmt.percent(bps: asset.toleranceBps))를 넘으면 프로그램이 정산을 막습니다.")
                .font(.caption2)
                .foregroundStyle(Palette.dim)
        }
    }
}

private struct IssuerCard: View {
    @EnvironmentObject private var store: Store
    var asset: Asset
    @State private var showingNew = false

    var body: some View {
        let ready = asset.reports.filter { $0.status == ReportStatus.verified }
        PartyCard(title: "발행인", subtitle: "통과한 기간의 수익을 정산") {
            if ready.isEmpty {
                Text("정산을 기다리는 기간이 없습니다.")
                    .font(.footnote)
                    .foregroundStyle(Palette.dim)
            }
            ForEach(ready) { report in
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(Fmt.period(report.start, report.end)).font(.subheadline.weight(.medium))
                        Text("수익 \(Fmt.won(report.revenue))")
                            .font(.caption)
                            .foregroundStyle(Palette.dim)
                    }
                    Spacer()
                    AsyncButton {
                        await store.act("process/settle", ["assetId": asset.id, "index": report.index])
                    } label: {
                        Text("정산").font(.subheadline.weight(.semibold))
                    }
                    .buttonStyle(.glassProminent)
                }
            }
            Text("통과하지 못한 기간은 정산할 수 없습니다. 데모에서는 판매 대금이 들어온 것으로 보고 테스트 원화를 채웁니다.")
                .font(.caption2)
                .foregroundStyle(Palette.dim)
                .fixedSize(horizontal: false, vertical: true)
            Button {
                showingNew = true
            } label: {
                Label("새 자산 등록", systemImage: "plus")
                    .font(.subheadline.weight(.semibold))
            }
            .buttonStyle(.glass)
        }
        .sheet(isPresented: $showingNew) {
            NewAssetSheet()
                .presentationDetents([.medium, .large])
        }
    }
}

private struct NewAssetSheet: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    @State private var templateId = 0
    @State private var name = ""
    @State private var totalUnits = 36_000

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("유형", selection: $templateId) {
                        ForEach(store.templates) { Text($0.label).tag($0.id) }
                    }
                    .pickerStyle(.segmented)
                    TextField("자산 이름", text: $name)
                    Stepper(value: $totalUnits, in: 1_000...1_000_000, step: 1_000) {
                        HStack {
                            Text("총 좌수")
                            Spacer()
                            Text(Fmt.units(totalUnits)).monospacedDigit()
                        }
                    }
                } footer: {
                    Text("1좌 10,000원. 발행, 보유 자격, 배당 계산은 모든 자산이 같은 규칙을 쓰고, 실적을 무엇으로 대조하느냐만 유형마다 다릅니다.")
                }
                Section {
                    AsyncButton {
                        let ok = await store.act("process/new-asset", ["template": templateId, "name": name, "totalUnits": totalUnits])
                        if ok { dismiss() }
                    } label: {
                        Text("등록하고 수익권 토큰 만들기").frame(maxWidth: .infinity)
                    }
                    .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            .navigationTitle("새 자산 등록")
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
        }
    }

    private func applyTemplate() {
        guard let template = store.templates.first(where: { $0.id == templateId }) else { return }
        name = template.name
        totalUnits = template.totalUnits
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

    var body: some View {
        let source = holders.contains { $0.id == from } ? from : (holders.first?.id ?? "")
        PartyCard(title: "플랫폼 운영자", subtitle: "누가 보유할 수 있는지 관리") {
            ForEach(accounts) { account in
                HStack {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(account.label).font(.subheadline.weight(.medium))
                        Text(account.status)
                            .font(.caption)
                            .foregroundStyle(Palette.dim)
                    }
                    Spacer()
                    Menu("변경") {
                        Button("일반투자자로 승인") { set(account.id, approved: true, professional: false) }
                        Button("전문투자자로 승인") { set(account.id, approved: true, professional: true) }
                        Button("자격 해제", role: .destructive) { set(account.id, approved: false, professional: account.professional ?? false) }
                    }
                    .buttonStyle(.glass)
                }
            }
            Divider().overlay(Palette.hairline)
            Text("강제 이전 (법원 명령, 키 분실)")
                .font(.caption)
                .foregroundStyle(Palette.dim)
            HStack {
                Text("보내는 보유자").font(.subheadline)
                Spacer()
                Picker("보내는 보유자", selection: Binding(get: { source }, set: { from = $0 })) {
                    ForEach(holders) { Text("\($0.label) · \(Fmt.units($0.units))").tag($0.id) }
                }
                .labelsHidden()
            }
            HStack {
                Text("받는 보유자").font(.subheadline)
                Spacer()
                Picker("받는 보유자", selection: $to) {
                    ForEach(accounts) { Text($0.label).tag($0.id) }
                }
                .labelsHidden()
            }
            Stepper(value: $units, in: 10...100_000, step: 10) {
                Text(Fmt.units(units))
                    .font(.subheadline)
                    .monospacedDigit()
            }
            HStack {
                Spacer()
                AsyncButton {
                    await store.act("process/force", ["assetId": asset.id, "from": source, "to": to, "units": units])
                } label: {
                    Text("실행").font(.subheadline.weight(.semibold))
                }
                .buttonStyle(.glass)
                .tint(Palette.bad)
                .disabled(source.isEmpty || source == to)
            }
        }
    }

    private func set(_ account: String, approved: Bool, professional: Bool) {
        Task {
            await store.act("process/investor", ["account": account, "approved": approved, "professional": professional])
        }
    }
}
