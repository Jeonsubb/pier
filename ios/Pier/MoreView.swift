import SwiftUI

/// Screens under the 전체 tab. Value-based, so links inside them (for example from the
/// demo console to a product) go through the same navigation stack.
enum MoreRoute: Hashable {
    case guide, console, connection, credits
}

struct MoreView: View {
    @EnvironmentObject private var store: Store

    var body: some View {
        Screen {
            if let account = store.state?.account {
                Card {
                    HStack(spacing: 14) {
                        Text(String(account.label.prefix(1)))
                            .font(.system(size: 20, weight: .bold))
                            .foregroundStyle(Palette.brand)
                            .frame(width: 52, height: 52)
                            .background(Palette.brandSoft, in: .circle)
                        VStack(alignment: .leading, spacing: 4) {
                            HStack(spacing: 6) {
                                Text(account.label)
                                    .font(.system(size: 19, weight: .bold))
                                    .foregroundStyle(Palette.ink)
                                Chip(text: account.status, tone: store.state?.portfolio.approved == true ? .brand : .warn)
                            }
                            Text("계좌 \(account.shortWallet)")
                                .font(.system(size: 13))
                                .monospacedDigit()
                                .foregroundStyle(Palette.dim)
                        }
                        Spacer()
                    }
                }
            }

            SectionHeader(title: "계좌 바꾸기")
            Card(padding: 8) {
                ForEach(store.state?.accounts ?? []) { account in
                    Button {
                        Task { await store.switchAccount(account.id) }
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
                            if account.id == store.accountId {
                                Image(systemName: "checkmark")
                                    .font(.system(size: 14, weight: .bold))
                                    .foregroundStyle(Palette.brand)
                            }
                        }
                        .padding(.horizontal, 12)
                        .padding(.vertical, 11)
                        .contentShape(.rect)
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("account-\(account.id)")
                }
            }

            SectionHeader(title: "서비스")
            Card(padding: 8) {
                NavigationLink(value: MoreRoute.guide) {
                    MenuRow(icon: "book.closed.fill", title: "Pier가 하는 일")
                }
                .buttonStyle(.plain)
                NavigationLink(value: MoreRoute.console) {
                    MenuRow(icon: "slider.horizontal.3", title: "데모 콘솔", detail: "다른 참여자 역할 실행")
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("open-console")
                NavigationLink(value: MoreRoute.connection) {
                    MenuRow(icon: "network", title: "연결 설정", detail: store.state?.network ?? "연결 전")
                }
                .buttonStyle(.plain)
                NavigationLink(value: MoreRoute.credits) {
                    MenuRow(icon: "photo.on.rectangle", title: "사진 출처")
                }
                .buttonStyle(.plain)
            }

            Text("데모 서비스입니다. 예치금은 테스트 원화이고, 상품의 설비와 선박은 가상이며 실제 돈과 연결돼 있지 않습니다.")
                .font(.system(size: 11.5))
                .foregroundStyle(Palette.dim)
                .padding(.horizontal, 4)
                .padding(.top, 10)
        }
        .navigationTitle("전체")
        .navigationBarTitleDisplayMode(.inline)
        .navigationDestination(for: MoreRoute.self) { route in
            switch route {
            case .guide: GuideView()
            case .console: ConsoleView()
            case .connection: ConnectionView()
            case .credits: CreditsView()
            }
        }
    }
}

private struct MenuRow: View {
    var icon: String
    var title: String
    var detail: String? = nil

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: icon)
                .font(.system(size: 15))
                .foregroundStyle(Palette.sub)
                .frame(width: 34, height: 34)
                .background(Palette.sunken, in: .rect(cornerRadius: 10))
            Text(title)
                .font(.system(size: 16, weight: .medium))
                .foregroundStyle(Palette.ink)
            Spacer()
            if let detail {
                Text(detail)
                    .font(.system(size: 13))
                    .foregroundStyle(Palette.dim)
            }
            Image(systemName: "chevron.right")
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(Palette.dim)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .contentShape(.rect)
    }
}

private struct GuideView: View {
    private let steps: [(String, String)] = [
        ("등록", "승인받은 발행인이 실물자산과 증권신고서, 실사 보고서 같은 서류의 해시, 검증기관, 수익 배분 비율을 등록합니다."),
        ("심사", "전자등록기관이 서류를 심사해 승인하면 발행 총량이 정해지고 청약 기간이 열립니다."),
        ("청약과 배정", "보유 승인을 받은 투자자만 청약합니다. 청약금은 마감까지 따로 보관되고, 마감 때 청약 수량대로 또는 비례해 배정하며 남는 금액은 돌려줍니다. 최소 모집에 못 미치면 발행이 취소됩니다."),
        ("발행", "배정된 수익권 토큰이 발행되고, 전자등록기관이 토큰 수량과 장부를 대사합니다. 수익권은 플랫폼을 거쳐야만 옮길 수 있습니다."),
        ("대조", "설비 실적이 기간마다 제출되고, 검증기관이 독립 자료로 계산한 값과 대조합니다."),
        ("정산", "통과한 기간의 수익만 들어와 정해진 비율로 나뉘고, 투자자는 원할 때 받아 갑니다."),
    ]

    var body: some View {
        Screen {
            Card {
                Text("부산의 실물자산에서 나오는 수익을, 검증된 실적만큼 나눠 받습니다.")
                    .font(.system(size: 19, weight: .bold))
                    .foregroundStyle(Palette.ink)
                    .lineSpacing(3)
                    .fixedSize(horizontal: false, vertical: true)
                ForEach(Array(steps.enumerated()), id: \.offset) { index, step in
                    HStack(alignment: .top, spacing: 12) {
                        Text("\(index + 1)")
                            .font(.system(size: 13, weight: .bold))
                            .foregroundStyle(Palette.brand)
                            .frame(width: 26, height: 26)
                            .background(Palette.brandSoft, in: .circle)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(step.0)
                                .font(.system(size: 16, weight: .semibold))
                                .foregroundStyle(Palette.ink)
                            Text(step.1)
                                .font(.system(size: 14))
                                .foregroundStyle(Palette.sub)
                                .lineSpacing(2)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    .padding(.top, 18)
                }
            }
            Card {
                Text("앱은 키를 갖지 않아요")
                    .font(Typo.heading)
                    .foregroundStyle(Palette.ink)
                Text("증권 앱이 증권사 서버를 거치듯, 계정 서버가 투자자를 대신해 서명합니다. 화면의 숫자는 모두 솔라나에 기록된 값을 읽어 온 것이고, 각 기록은 탐색기에서 직접 확인할 수 있습니다.")
                    .font(.system(size: 14))
                    .foregroundStyle(Palette.sub)
                    .lineSpacing(3)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 8)
            }
        }
        .navigationTitle("Pier가 하는 일")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarVisibility(.hidden, for: .tabBar)
    }
}

private struct ConnectionView: View {
    @EnvironmentObject private var store: Store
    @State private var draft = ""

    var body: some View {
        Screen {
            Card {
                InfoRow(label: "네트워크", value: store.state?.network ?? "연결 전")
                InfoRow(label: "결제 수단", value: "테스트 원화 토큰")
                InfoRow(label: "프로그램", value: store.state.map { String($0.programId.prefix(8)) + "…" } ?? "")
            }
            Card {
                Text("계정 서버 주소")
                    .font(Typo.heading)
                    .foregroundStyle(Palette.ink)
                TextField("http://127.0.0.1:8787", text: $draft)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .keyboardType(.URL)
                    .font(.system(size: 15, design: .monospaced))
                    .padding(12)
                    .background(Palette.sunken, in: .rect(cornerRadius: 12))
                    .padding(.top, 10)
                Button("적용") {
                    store.serverURL = draft.trimmingCharacters(in: .whitespaces)
                    Task { await store.refresh() }
                }
                .buttonStyle(FillButtonStyle(height: 48))
                .padding(.top, 12)
                Text("실제 아이폰에서 쓸 때는 데모 서버를 켠 맥의 주소로 바꿔 주세요.")
                    .font(Typo.caption)
                    .foregroundStyle(Palette.dim)
                    .padding(.top, 10)
            }
        }
        .navigationTitle("연결 설정")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarVisibility(.hidden, for: .tabBar)
        .onAppear { draft = store.serverURL }
    }
}

private struct CreditsView: View {
    private let credits: [(String, String, String, String)] = [
        ("photo-solar", "부산신항 물류창고", "Romlogistics, CC BY-SA 3.0", "https://commons.wikimedia.org/wiki/File:Pantos_Logistics_-_Busan_New_Port_Warehouse.jpg"),
        ("photo-solar-2", "지붕 태양광", "Asurnipal, CC BY-SA 4.0", "https://commons.wikimedia.org/wiki/File:Dornbirn-Rhombergs_Fabrik-photovoltaic_systems-01ASD.jpg"),
        ("photo-ship", "로터 세일을 단 선박", "Wilsca, CC BY-SA 4.0", "https://commons.wikimedia.org/wiki/File:Norsepower_rotor_sails_modern_version_of_flettner_rotor.jpg"),
    ]

    var body: some View {
        Screen {
            Text("상품 사진은 참고 사진이며, 위키미디어 공용에 공개된 사진을 크기만 줄여 사용했습니다. 사진 속 건물과 선박은 이 서비스의 상품과 관계가 없습니다.")
                .font(.system(size: 13))
                .foregroundStyle(Palette.dim)
                .lineSpacing(2)
                .padding(.horizontal, 4)
            ForEach(credits, id: \.0) { credit in
                Card(padding: 12) {
                    HStack(spacing: 12) {
                        Image(credit.0)
                            .resizable()
                            .scaledToFill()
                            .frame(width: 72, height: 54)
                            .clipShape(.rect(cornerRadius: 10))
                        VStack(alignment: .leading, spacing: 3) {
                            Text(credit.1)
                                .font(.system(size: 15, weight: .semibold))
                                .foregroundStyle(Palette.ink)
                            Text(credit.2)
                                .font(Typo.caption)
                                .foregroundStyle(Palette.dim)
                            if let url = URL(string: credit.3) {
                                Link("원본 보기", destination: url)
                                    .font(.system(size: 13, weight: .semibold))
                                    .foregroundStyle(Palette.brand)
                            }
                        }
                        Spacer()
                    }
                }
            }
        }
        .navigationTitle("사진 출처")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarVisibility(.hidden, for: .tabBar)
    }
}
