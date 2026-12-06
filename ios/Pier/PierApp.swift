import SwiftUI

@main
struct PierApp: App {
    @StateObject private var store = Store()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(store)
                .preferredColorScheme(.dark)
                .tint(Palette.mint)
        }
    }
}

enum AppTab: Hashable {
    case home, my, process, more
}

struct RootView: View {
    @EnvironmentObject private var store: Store
    @State private var tab: AppTab = .home

    var body: some View {
        TabView(selection: $tab) {
            Tab("홈", systemImage: "house.fill", value: AppTab.home) {
                NavigationStack { HomeView() }
            }
            Tab("내 자산", systemImage: "chart.pie.fill", value: AppTab.my) {
                NavigationStack { MyView() }
            }
            Tab("진행 과정", systemImage: "arrow.triangle.branch", value: AppTab.process) {
                NavigationStack { ProcessView() }
            }
            Tab("전체", systemImage: "square.grid.2x2.fill", value: AppTab.more) {
                NavigationStack { MoreView() }
            }
        }
        .tabBarMinimizeBehavior(.onScrollDown)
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
            return notice.isError ? .error : .success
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

/// Shown while the first load is in flight, or when the server cannot be reached.
struct LoadingOrError: View {
    @EnvironmentObject private var store: Store

    var body: some View {
        if let error = store.connectionError {
            ContentUnavailableView {
                Label("연결하지 못했습니다", systemImage: "wifi.slash")
            } description: {
                Text(error)
            } actions: {
                Button("다시 시도") { Task { await store.refresh() } }
                    .buttonStyle(.glassProminent)
            }
        } else {
            ProgressView()
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}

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
            Label(store.state?.account.label ?? "계정", systemImage: "person.crop.circle")
                .labelStyle(.titleAndIcon)
                .font(.subheadline.weight(.medium))
        }
    }
}
