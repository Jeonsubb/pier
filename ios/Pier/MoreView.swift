import SwiftUI

struct MoreView: View {
    @EnvironmentObject private var store: Store
    @State private var serverDraft = ""

    private let steps: [(String, String)] = [
        ("등록", "승인받은 발행인이 실물자산과 서류 해시, 검증기관, 수익 배분 비율을 등록합니다."),
        ("발행", "보유 승인을 받은 투자자만 수익권을 삽니다. 수익권은 플랫폼을 거쳐야만 옮길 수 있습니다."),
        ("대조", "설비 실적이 기간마다 제출되고, 검증기관이 독립 자료로 계산한 값과 대조합니다."),
        ("정산", "통과한 기간의 수익만 들어와 정해진 비율로 나뉘고, 투자자는 원할 때 받아 갑니다."),
    ]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                SectionTitle(title: "계정")
                GlassEffectContainer(spacing: 10) {
                    VStack(spacing: 10) {
                        ForEach(store.state?.accounts ?? []) { account in
                            Button {
                                Task { await store.switchAccount(account.id) }
                            } label: {
                                HStack {
                                    VStack(alignment: .leading, spacing: 3) {
                                        Text(account.label).font(.headline)
                                        Text("\(account.status) · \(account.hint)")
                                            .font(.caption)
                                            .foregroundStyle(Palette.dim)
                                    }
                                    Spacer()
                                    if account.id == store.accountId {
                                        Image(systemName: "checkmark.circle.fill")
                                            .foregroundStyle(Palette.mint)
                                    }
                                }
                                .glassCard(cornerRadius: 20, padding: 14)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                AsyncButton {
                    await store.act("faucet")
                } label: {
                    Text("테스트 원화 1,000만 원 받기")
                        .font(.subheadline.weight(.semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 6)
                }
                .buttonStyle(.glass)

                SectionTitle(title: "이 서비스가 하는 일")
                VStack(alignment: .leading, spacing: 14) {
                    ForEach(Array(steps.enumerated()), id: \.offset) { index, step in
                        HStack(alignment: .top, spacing: 12) {
                            Text("\(index + 1)")
                                .font(.caption.weight(.bold))
                                .frame(width: 22, height: 22)
                                .background(Palette.hairline, in: .circle)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(step.0).font(.subheadline.weight(.semibold))
                                Text(step.1)
                                    .font(.footnote)
                                    .foregroundStyle(Palette.dim)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                        }
                    }
                }
                .glassCard()

                SectionTitle(title: "환경")
                VStack(alignment: .leading, spacing: 10) {
                    FactRow(label: "네트워크", value: store.state?.network ?? "연결 전")
                    FactRow(label: "결제 수단", value: "테스트 원화 토큰")
                    Divider().overlay(Palette.hairline)
                    Text("계정 서버 주소")
                        .font(.caption)
                        .foregroundStyle(Palette.dim)
                    HStack {
                        TextField("http://127.0.0.1:8787", text: $serverDraft)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .keyboardType(.URL)
                            .font(.footnote.monospaced())
                        Button("적용") {
                            store.serverURL = serverDraft.trimmingCharacters(in: .whitespaces)
                            Task { await store.refresh() }
                        }
                        .buttonStyle(.glass)
                    }
                    Text("앱은 키를 갖지 않습니다. 증권 앱처럼 계정 서버가 투자자를 대신해 서명하고, 화면의 숫자는 모두 솔라나에 기록된 값을 읽어 옵니다. 실제 돈이나 실제 설비와 연결돼 있지 않은 데모입니다.")
                        .font(.caption2)
                        .foregroundStyle(Palette.faint)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .glassCard()
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 24)
        }
        .seaScreen()
        .navigationTitle("전체")
        .onAppear { serverDraft = store.serverURL }
    }
}
