import Foundation
import SwiftUI

/// Banner shown after an action: what happened, or why it was refused.
struct Notice: Identifiable, Equatable {
    let id = UUID()
    var text: String
    var isError: Bool
    /// The action went through, but the outcome needs attention (for example a held report).
    var isWarning = false
    var link: URL?
    /// Seconds from sending to confirmation on chain, when the action was a transaction.
    var seconds: Int?
}

/// A transaction on its way: signed by the account server, sent, then confirmed.
/// The server does all three in one request, so the app shows signing briefly,
/// then sending with a running clock, then the outcome.
struct TxFlight: Identifiable, Equatable {
    enum Phase { case signing, sending, confirmed, failed }
    let id = UUID()
    var phase: Phase
    let started: Date
    var seconds: Int?
    var link: URL?
}

/// Holds what the account server reports and sends the user's requests to it.
///
/// The app keeps no keys. Like a brokerage app, it asks the account manager to
/// act for the signed-in investor, and reads everything back from the chain.
@MainActor
final class Store: ObservableObject {
    @Published var state: AppState?
    @Published var templates: [AssetTemplate] = []
    @Published var notice: Notice?
    @Published var connectionError: String?
    @Published var isBusy = false
    /// The transaction in flight, if any.
    @Published var tx: TxFlight?
    /// Sheets that show the transaction progress themselves; the floating one stays hidden meanwhile.
    @Published var inlineTxHosts = 0
    /// How long the last transaction took to confirm.
    @Published var lastTxSeconds: Int?
    /// Product picked in the demo console, kept while moving between screens.
    @Published var consoleAssetId: Int?
    private var lastTick = 0

    @Published var accountId: String {
        didSet { UserDefaults.standard.set(accountId, forKey: "accountId") }
    }
    @Published var serverURL: String {
        didSet { UserDefaults.standard.set(serverURL, forKey: "serverURL") }
    }

    init() {
        accountId = UserDefaults.standard.string(forKey: "accountId") ?? "investorA"
        serverURL = UserDefaults.standard.string(forKey: "serverURL") ?? "http://127.0.0.1:8787"
    }

    // MARK: Reading

    func asset(_ id: Int) -> Asset? {
        state?.assets.first { $0.id == id }
    }

    func holding(_ assetId: Int) -> Holding? {
        state?.portfolio.holdings.first { $0.assetId == assetId }
    }

    func subscription(_ assetId: Int) -> Subscription? {
        state?.portfolio.subscription(assetId)
    }

    /// Fetches a file the account server publishes, such as a filed document.
    func download(_ uri: String) async -> Data? {
        let path = uri.hasPrefix("/") ? String(uri.dropFirst()) : uri
        guard let url = URL(string: "\(serverURL)/\(path)") else { return nil }
        var request = URLRequest(url: url)
        request.timeoutInterval = 15
        request.cachePolicy = .reloadIgnoringLocalCacheData
        guard let (data, response) = try? await URLSession.shared.data(for: request),
              (response as? HTTPURLResponse)?.statusCode == 200 else { return nil }
        return data
    }

    func holders(_ assetId: Int) -> [Holder] {
        state?.holders.first { $0.assetId == assetId }?.holders ?? []
    }

    func refresh() async {
        guard let url = URL(string: "\(serverURL)/api/state?account=\(accountId)") else {
            connectionError = "서버 주소가 올바르지 않습니다."
            return
        }
        do {
            var request = URLRequest(url: url)
            request.timeoutInterval = 20
            let (data, _) = try await URLSession.shared.data(for: request)
            var decoded = try JSONDecoder().decode(AppState.self, from: data)
            // Only touch the screen when something changed, or every half minute so
            // countdowns and offering stages keep up with the clock.
            let tick = Wall.now / 30
            if let current = state {
                decoded.now = current.now
                if decoded == current && tick == lastTick {
                    connectionError = nil
                    return
                }
            }
            lastTick = tick
            withAnimation(.snappy) { state = decoded }
            connectionError = nil
        } catch is CancellationError {
            // The view went away; nothing to report.
        } catch let error as URLError where error.code == .cancelled {
            // Same as above.
        } catch {
            connectionError = "계정 서버에 연결하지 못했습니다. 서버가 켜져 있는지 확인해 주세요."
        }
    }

    func loadTemplates() async {
        guard templates.isEmpty, let url = URL(string: "\(serverURL)/api/templates") else { return }
        if let (data, _) = try? await URLSession.shared.data(from: url),
           let decoded = try? JSONDecoder().decode([AssetTemplate].self, from: data) {
            templates = decoded
        }
    }

    // MARK: Acting

    /// Sends a request and reloads. The caller decides how to show the outcome.
    func request(_ path: String, _ body: [String: Any] = [:]) async -> ActionResult {
        guard let url = URL(string: "\(serverURL)/api/\(path)") else {
            return ActionResult(ok: false, error: "서버 주소가 올바르지 않습니다.")
        }
        isBusy = true
        defer { isBusy = false }
        let flight = TxFlight(phase: .signing, started: Date())
        withAnimation(.snappy) { tx = flight }
        Task {
            try? await Task.sleep(for: .milliseconds(450))
            if tx?.id == flight.id, tx?.phase == .signing {
                withAnimation(.snappy) { tx?.phase = .sending }
            }
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 60
        request.setValue("application/json", forHTTPHeaderField: "content-type")
        var payload = body
        if payload["account"] == nil { payload["account"] = accountId }
        request.httpBody = try? JSONSerialization.data(withJSONObject: payload)
        do {
            let (data, _) = try await URLSession.shared.data(for: request)
            let result = try JSONDecoder().decode(ActionResult.self, from: data)
            finish(flight, ok: result.ok, link: result.explorer.flatMap(URL.init(string:)))
            await refresh()
            return result
        } catch {
            finish(flight, ok: false, link: nil)
            return ActionResult(ok: false, error: "계정 서버에 연결하지 못했습니다.")
        }
    }

    private func finish(_ flight: TxFlight, ok: Bool, link: URL?) {
        let seconds = max(1, Int(Date().timeIntervalSince(flight.started).rounded()))
        lastTxSeconds = ok ? seconds : nil
        guard tx?.id == flight.id else { return }
        withAnimation(.snappy) {
            tx?.phase = ok ? .confirmed : .failed
            tx?.seconds = seconds
            tx?.link = link
        }
        Task {
            try? await Task.sleep(for: .seconds(2.5))
            if tx?.id == flight.id { withAnimation(.easeOut(duration: 0.25)) { tx = nil } }
        }
    }

    /// Sends a request and shows the outcome as a banner. Returns whether it went through.
    @discardableResult
    func act(_ path: String, _ body: [String: Any] = [:]) async -> Bool {
        let result = await request(path, body)
        if result.ok {
            show(result.text ?? "처리했습니다", isError: false, isWarning: result.warn ?? false,
                 link: result.explorer.flatMap(URL.init(string:)),
                 seconds: result.signature == nil ? nil : lastTxSeconds)
        } else {
            show(result.error ?? "처리하지 못했습니다", isError: true)
        }
        return result.ok
    }

    func show(_ text: String, isError: Bool, isWarning: Bool = false, link: URL? = nil, seconds: Int? = nil) {
        let next = Notice(text: text, isError: isError, isWarning: isWarning, link: link, seconds: seconds)
        withAnimation(.spring(duration: 0.35)) { notice = next }
        Task {
            try? await Task.sleep(for: .seconds(isError || isWarning ? 5 : 3.5))
            if notice?.id == next.id {
                withAnimation(.easeOut(duration: 0.25)) { notice = nil }
            }
        }
    }

    func switchAccount(_ id: String) async {
        accountId = id
        await refresh()
    }
}
