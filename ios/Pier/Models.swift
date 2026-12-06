import Foundation

// Shapes returned by the account server (server/index.ts).

struct AppState: Codable {
    var network: String
    var programId: String
    var account: AccountInfo
    var accounts: [AccountInfo]
    var portfolio: Portfolio
    var assets: [Asset]
    var holders: [AssetHolders]
    var activity: [Activity]
}

struct AccountInfo: Codable, Identifiable, Hashable {
    var id: String
    var label: String
    var hint: String
    var status: String
    var approved: Bool?
    var professional: Bool?
}

struct Portfolio: Codable {
    var invested: Int
    var claimable: Int
    var claimed: Int
    var balance: Int
    var approved: Bool
    var professional: Bool
    var holdings: [Holding]
}

struct Holding: Codable, Identifiable, Hashable {
    var assetId: Int
    var units: Int
    var claimable: Int
    var claimed: Int
    var id: Int { assetId }
}

struct Asset: Codable, Identifiable, Hashable {
    var id: Int
    var address: String
    var name: String
    var location: String
    var assetType: Int
    var metricUnit: Int
    var unitPrice: Int
    var totalUnits: Int
    var unitsSold: Int
    var retailCapUnits: Int
    var toleranceBps: Int
    var open: Bool
    var annualYield: Double?
    var yieldDays: Double
    var waiting: Waiting
    var investorShareBps: Int
    var splits: [Split]
    var totalRevenueSettled: Int
    var totalToInvestors: Int
    var totalMetricVerified: Int
    var issuer: String
    var verifier: String
    var unitMint: String
    var docHash: String
    var explorer: String
    var reports: [Report]

    var soldRatio: Double { totalUnits > 0 ? Double(unitsSold) / Double(totalUnits) : 0 }
    var settledReports: [Report] { reports.filter { $0.status == ReportStatus.settled } }
}

struct Waiting: Codable, Hashable {
    var submitted: Int
    var verified: Int
    var flagged: Int
}

struct Split: Codable, Hashable {
    var role: Int
    var bps: Int
    var name: String
}

struct Report: Codable, Identifiable, Hashable {
    var index: Int
    var address: String
    var start: Int
    var end: Int
    var metric: Int
    var reference: Int
    var deviationBps: Int
    var revenue: Int
    var investorAmount: Int
    var status: Int
    var dataUri: String
    var evidenceUri: String
    var submittedAt: Int
    var verifiedAt: Int
    var settledAt: Int
    var explorer: String
    var id: Int { index }
}

enum ReportStatus {
    static let submitted = 0
    static let verified = 1
    static let flagged = 2
    static let rejected = 3
    static let settled = 4
}

struct AssetHolders: Codable {
    var assetId: Int
    var holders: [Holder]
}

struct Holder: Codable, Identifiable, Hashable {
    var id: String
    var label: String
    var units: Int
}

struct Activity: Codable, Identifiable, Hashable {
    var signature: String
    var time: Int
    var actor: String
    var text: String
    var assetAddress: String?
    var mine: Bool
    var amount: Int?
    var explorer: String
    var id: String { signature }
}

struct ActionResult: Codable {
    var ok: Bool
    var warn: Bool?
    var text: String?
    var error: String?
    var signature: String?
    var explorer: String?
}

struct AssetTemplate: Codable, Identifiable, Hashable {
    var id: Int
    var label: String
    var name: String
    var totalUnits: Int
}
