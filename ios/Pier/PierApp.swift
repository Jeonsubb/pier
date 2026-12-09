import SwiftUI

@main
struct PierApp: App {
    @StateObject private var store = Store()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(store)
                .tint(Palette.brand)
        }
    }
}

enum AppTab: Hashable {
    case home, products, my, news, more
}

/// Where a tap on a product leads: its page, optionally on a given section.
/// Without one, the page opens where it matters for the product's stage.
struct AssetRoute: Hashable {
    var id: Int
    var section: DetailSection? = nil
}

struct RootView: View {
    @EnvironmentObject private var store: Store
    @State private var tab: AppTab = .home

    var body: some View {
        TabView(selection: $tab) {
            Tab("홈", systemImage: "house.fill", value: AppTab.home) {
                NavigationStack { HomeView(tab: $tab).assetDestination() }
            }
            Tab("상품", systemImage: "square.grid.2x2.fill", value: AppTab.products) {
                NavigationStack { ProductsView().assetDestination() }
            }
            Tab("내 자산", systemImage: "chart.pie.fill", value: AppTab.my) {
                NavigationStack { MyView(tab: $tab).assetDestination() }
            }
            Tab("소식", systemImage: "bell.fill", value: AppTab.news) {
                NavigationStack { NewsView().assetDestination() }
            }
            Tab("전체", systemImage: "line.3.horizontal", value: AppTab.more) {
                NavigationStack { MoreView().assetDestination() }
            }
        }
        .overlay(alignment: .top) {
            if let flight = store.tx, store.inlineTxHosts == 0, store.notice == nil,
               flight.phase == .signing || flight.phase == .sending {
                TxProgressView(flight: flight, floating: true)
                    .padding(.top, 6)
                    .transition(.move(edge: .top).combined(with: .opacity))
            }
        }
        .overlay(alignment: .top) {
            if let notice = store.notice {
                NoticeBanner(notice: notice)
                    .padding(.top, 6)
                    .transition(.move(edge: .top).combined(with: .opacity))
                    .onTapGesture { withAnimation { store.notice = nil } }
            }
        }
        .sensoryFeedback(trigger: store.notice?.id) { _, _ in
            guard let notice = store.notice else { return nil }
            return notice.isError ? .error : notice.isWarning ? .warning : .success
        }
        .task {
            // Keep in step with the chain while the app is open.
            while !Task.isCancelled {
                await store.refresh()
                try? await Task.sleep(for: .seconds(4))
            }
        }
    }
}

extension View {
    func assetDestination() -> some View {
        navigationDestination(for: AssetRoute.self) { route in
            AssetDetailView(assetId: route.id, initialSection: route.section)
        }
    }
}

/// Account switcher in the toolbar, like the account selector of a broker app.
struct AccountMenu: View {
    @EnvironmentObject private var store: Store

    var body: some View {
        Menu {
            ForEach(store.state?.accounts ?? []) { account in
                Button {
                    Task { await store.switchAccount(account.id) }
                } label: {
                    Label("\(account.label) · \(account.status)",
                          systemImage: account.id == store.accountId ? "checkmark" : "person")
                }
            }
        } label: {
            HStack(spacing: 4) {
                Text(store.state?.account.label ?? "계좌")
                Image(systemName: "chevron.down").font(.system(size: 10, weight: .bold))
            }
            .font(.system(size: 15, weight: .semibold))
        }
        .accessibilityIdentifier("account-menu")
    }
}

/// App name in the leading corner of the main screens.
struct Wordmark: ToolbarContent {
    var body: some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) {
            Text("Pier")
                .font(.system(size: 22, weight: .heavy))
                .foregroundStyle(Palette.ink)
                .fixedSize()
        }
        .sharedBackgroundVisibility(.hidden)
    }
}
