import Foundation

// Shapes returned by the account server (app/src/api.ts, served by server/index.ts).
//
// Fields added later are decoded leniently, so an older server still loads.

extension KeyedDecodingContainer {
    func lenient<T: Decodable>(_ key: Key, _ fallback: T) -> T {
        (try? decodeIfPresent(T.self, forKey: key)) ?? fallback
    }
}

/// Wall-clock time in unix seconds. Offering periods are compared against it.
enum Wall {
    static var now: Int { Int(Date().timeIntervalSince1970) }
}

struct AppState: Codable, Equatable {
    var network: String
    var programId: String
    var account: AccountInfo
    var accounts: [AccountInfo]
    var portfolio: Portfolio
    var assets: [Asset]
    var holders: [AssetHolders]
    var activity: [Activity]
    /// Server time of this snapshot.
    var now: Int
    /// Verification record per issuer, across their products.
    var issuers: [IssuerTrust]

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        network = try c.decode(String.self, forKey: .network)
        programId = try c.decode(String.self, forKey: .programId)
        account = try c.decode(AccountInfo.self, forKey: .account)
        accounts = try c.decode([AccountInfo].self, forKey: .accounts)
        portfolio = try c.decode(Portfolio.self, forKey: .portfolio)
        assets = try c.decode([Asset].self, forKey: .assets)
        holders = c.lenient(.holders, [])
        activity = c.lenient(.activity, [])
        now = c.lenient(.now, Wall.now)
        issuers = c.lenient(.issuers, [])
    }
}

/// The operator's performance bond: part of its share of every settlement is
/// held, and goes to investors when a report it submitted turns out inflated.
struct Reserve: Codable, Hashable {
    /// Share of the operator's cut held back at each settlement.
    var bps: Int
    var balance: Int
    /// Everything held back so far, before slashes and releases.
    var withheldTotal: Int
    var slashedTotal: Int
    var releasedTotal: Int
    var slashes: [Slash]

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        bps = c.lenient(.bps, 0)
        balance = c.lenient(.balance, 0)
        withheldTotal = c.lenient(.withheldTotal, 0)
        slashedTotal = c.lenient(.slashedTotal, 0)
        releasedTotal = c.lenient(.releasedTotal, 0)
        slashes = c.lenient(.slashes, [])
    }
}

struct Slash: Codable, Hashable, Identifiable {
    var index: Int
    var period: String
    var amount: Int
    var deviationBps: Int
    var at: Int
    var id: String { "\(index)-\(at)" }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        index = c.lenient(.index, 0)
        period = c.lenient(.period, "")
        amount = c.lenient(.amount, 0)
        deviationBps = c.lenient(.deviationBps, 0)
        at = c.lenient(.at, 0)
    }
}

/// How often a product's reports passed verification, computed from the chain.
struct TrustRecord: Codable, Hashable {
    var reports: Int
    var settled: Int
    var flagged: Int
    var rejected: Int
    /// 0...1, nil until a report has been decided.
    var passRate: Double?
    var avgDeviationBps: Int
    var slashedTotal: Int

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        reports = c.lenient(.reports, 0)
        settled = c.lenient(.settled, 0)
        flagged = c.lenient(.flagged, 0)
        rejected = c.lenient(.rejected, 0)
        passRate = c.lenient(.passRate, nil as Double?)
        avgDeviationBps = c.lenient(.avgDeviationBps, 0)
        slashedTotal = c.lenient(.slashedTotal, 0)
    }
}

struct IssuerTrust: Codable, Hashable, Identifiable {
    var name: String
    var assets: Int
    var reports: Int
    var passRate: Double?
    var flagged: Int
    var rejected: Int
    var slashedTotal: Int
    var id: String { name }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        name = c.lenient(.name, "")
        assets = c.lenient(.assets, 0)
        reports = c.lenient(.reports, 0)
        passRate = c.lenient(.passRate, nil as Double?)
        flagged = c.lenient(.flagged, 0)
        rejected = c.lenient(.rejected, 0)
        slashedTotal = c.lenient(.slashedTotal, 0)
    }
}

/// Reference value of the verified carbon reduction. Not paid out; shown for context.
struct CarbonValue: Codable, Hashable {
    var tonnes: Double
    var refPriceKrwPerT: Int
    var refPriceLabel: String
    var source: String
    var valueKrw: Int
    var note: String

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        tonnes = c.lenient(.tonnes, 0)
        refPriceKrwPerT = c.lenient(.refPriceKrwPerT, 0)
        refPriceLabel = c.lenient(.refPriceLabel, "")
        source = c.lenient(.source, "")
        valueKrw = c.lenient(.valueKrw, 0)
        note = c.lenient(.note, "")
    }
}

struct AccountInfo: Codable, Identifiable, Hashable {
    var id: String
    var label: String
    var hint: String
    var status: String
    var wallet: String?
    var approved: Bool?
    var professional: Bool?

    /// Wallet address in the short form a bank app uses for account numbers.
    var shortWallet: String {
        guard let wallet, wallet.count > 10 else { return "" }
        return "\(wallet.prefix(4))…\(wallet.suffix(4))"
    }
}

struct Portfolio: Codable, Equatable {
    var invested: Int
    var claimable: Int
    var claimed: Int
    var balance: Int
    var approved: Bool
    var professional: Bool
    var holdings: [Holding]
    /// Subscription money held in escrow until the offering closes.
    var pendingSubscriptions: Int
    var subscriptions: [Subscription]

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        invested = c.lenient(.invested, 0)
        claimable = c.lenient(.claimable, 0)
        claimed = c.lenient(.claimed, 0)
        balance = c.lenient(.balance, 0)
        approved = c.lenient(.approved, false)
        professional = c.lenient(.professional, false)
        holdings = c.lenient(.holdings, [])
        pendingSubscriptions = c.lenient(.pendingSubscriptions, 0)
        subscriptions = c.lenient(.subscriptions, [])
    }

    /// Dividends earned so far, collected or not.
    var earned: Int { claimed + claimable }
    /// Holdings at cost, cash, money waiting in escrow, and dividends waiting to be collected.
    var total: Int { invested + balance + pendingSubscriptions + claimable }

    func subscription(_ assetId: Int) -> Subscription? {
        subscriptions.first { $0.assetId == assetId }
    }
    var earnedRatio: Double? { invested > 0 ? Double(earned) / Double(invested) : nil }
}

struct Holding: Codable, Identifiable, Hashable {
    var assetId: Int
    var units: Int
    /// Units under a disposal restriction (pledge, attachment). They cannot be transferred.
    var locked: Int
    /// Units offered in a sell order. They stay put until sold or the order is cancelled.
    var listed: Int
    var claimable: Int
    var claimed: Int
    var id: Int { assetId }
    var earned: Int { claimed + claimable }
    /// Units free to move: not restricted and not offered for sale.
    var transferable: Int { max(0, units - locked - listed) }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        assetId = try c.decode(Int.self, forKey: .assetId)
        units = c.lenient(.units, 0)
        locked = c.lenient(.locked, 0)
        listed = c.lenient(.listed, 0)
        claimable = c.lenient(.claimable, 0)
        claimed = c.lenient(.claimed, 0)
    }
}

/// One subscription to one offering. Money waits in escrow until the close.
struct Subscription: Codable, Identifiable, Hashable {
    var assetId: Int
    var requested: Int
    var paid: Int
    var allocated: Int
    var refunded: Int
    var settled: Bool
    var id: Int { assetId }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        assetId = try c.decode(Int.self, forKey: .assetId)
        requested = c.lenient(.requested, 0)
        paid = c.lenient(.paid, 0)
        allocated = c.lenient(.allocated, 0)
        refunded = c.lenient(.refunded, 0)
        settled = c.lenient(.settled, false)
    }
}

/// A filed document. Only its SHA-256 is on chain; the file sits at `uri` on the account server.
struct AssetDocument: Codable, Hashable, Identifiable {
    var kind: Int
    var name: String
    var hash: String
    var uri: String?
    var id: Int { kind }

    var shortHash: String {
        hash.count > 16 ? "\(hash.prefix(8))…\(hash.suffix(6))" : hash
    }
}

/// Where an asset stands in the issuance process.
enum AssetStage: Hashable {
    /// Filed, waiting for the registrar's review.
    case review
    /// Approved, but the subscription period has not started.
    case upcoming
    /// Taking subscriptions.
    case offering
    /// The period is over; waiting for the close and allocation.
    case closing
    /// Issued; performance is reported and paid out.
    case operating
    /// Below the minimum at the close; every subscription is refunded.
    case cancelled
    /// Matured: the final amount was paid out and the units are retired.
    case redeemed
}

enum AssetStatus {
    static let draft = 0
    static let offering = 1
    static let issued = 2
    static let cancelled = 3
    static let redeemed = 4
}

/// A holder's offer to sell units at a fixed price per unit.
struct Listing: Codable, Identifiable, Hashable {
    var seller: String
    var sellerLabel: String
    var units: Int
    var price: Int
    var updatedAt: Int
    var id: String { seller }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        seller = c.lenient(.seller, "")
        sellerLabel = c.lenient(.sellerLabel, "")
        units = c.lenient(.units, 0)
        price = c.lenient(.price, 0)
        updatedAt = c.lenient(.updatedAt, 0)
    }
}

/// One verifier's independent reference value for a report.
struct Attestation: Codable, Hashable {
    var verifier: String
    var reference: Int

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        verifier = c.lenient(.verifier, "")
        reference = c.lenient(.reference, 0)
    }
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
    var status: Int
    var statusName: String
    var offeringStart: Int
    var offeringEnd: Int
    var minUnits: Int
    var approvedAt: Int
    var issuedAt: Int
    var unitsRequested: Int
    var subscriberCount: Int
    var allocNum: Int
    var allocDen: Int
    var escrow: Int
    var raised: Int
    var supplyCheckedAt: Int
    var supplyChecks: Int
    /// Unit tokens in existence, read from the mint.
    var mintSupply: Int?
    var docs: [AssetDocument]
    /// Grams of CO2 avoided per 1,000 metric units.
    var co2Factor: Int
    var totalCo2Kg: Int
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
    /// Independent verifiers; `quorum` of them must attest each report.
    var verifiers: [String]
    var quorum: Int
    /// Device key of the asset's meter. Every report carries its signature.
    var meter: String
    var maturityAt: Int
    var redeemedAt: Int
    var redemptionAmount: Int
    var unitsRetired: Int
    /// Open sell orders, cheapest first.
    var listings: [Listing]
    var unitMint: String
    var docHash: String
    var explorer: String
    var reports: [Report]
    var reserve: Reserve?
    var trust: TrustRecord?
    var carbon: CarbonValue?

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(Int.self, forKey: .id)
        address = c.lenient(.address, "")
        name = c.lenient(.name, "")
        location = c.lenient(.location, "")
        assetType = c.lenient(.assetType, 0)
        metricUnit = c.lenient(.metricUnit, 0)
        unitPrice = c.lenient(.unitPrice, 10_000)
        totalUnits = c.lenient(.totalUnits, 0)
        unitsSold = c.lenient(.unitsSold, 0)
        retailCapUnits = c.lenient(.retailCapUnits, 0)
        toleranceBps = c.lenient(.toleranceBps, 0)
        open = c.lenient(.open, false)
        status = c.lenient(.status, open ? AssetStatus.offering : AssetStatus.issued)
        statusName = c.lenient(.statusName, "")
        offeringStart = c.lenient(.offeringStart, 0)
        offeringEnd = c.lenient(.offeringEnd, 0)
        minUnits = c.lenient(.minUnits, 0)
        approvedAt = c.lenient(.approvedAt, 0)
        issuedAt = c.lenient(.issuedAt, 0)
        unitsRequested = c.lenient(.unitsRequested, 0)
        subscriberCount = c.lenient(.subscriberCount, 0)
        allocNum = c.lenient(.allocNum, 0)
        allocDen = c.lenient(.allocDen, 0)
        escrow = c.lenient(.escrow, 0)
        raised = c.lenient(.raised, 0)
        supplyCheckedAt = c.lenient(.supplyCheckedAt, 0)
        supplyChecks = c.lenient(.supplyChecks, 0)
        mintSupply = c.lenient(.mintSupply, nil as Int?)
        docs = c.lenient(.docs, [])
        co2Factor = c.lenient(.co2Factor, 0)
        totalCo2Kg = c.lenient(.totalCo2Kg, 0)
        annualYield = c.lenient(.annualYield, nil as Double?)
        yieldDays = c.lenient(.yieldDays, 0)
        waiting = c.lenient(.waiting, Waiting(submitted: 0, verified: 0, flagged: 0))
        investorShareBps = c.lenient(.investorShareBps, 10_000)
        splits = c.lenient(.splits, [])
        totalRevenueSettled = c.lenient(.totalRevenueSettled, 0)
        totalToInvestors = c.lenient(.totalToInvestors, 0)
        totalMetricVerified = c.lenient(.totalMetricVerified, 0)
        issuer = c.lenient(.issuer, "")
        verifier = c.lenient(.verifier, "")
        verifiers = c.lenient(.verifiers, [])
        quorum = c.lenient(.quorum, 1)
        meter = c.lenient(.meter, "")
        maturityAt = c.lenient(.maturityAt, 0)
        redeemedAt = c.lenient(.redeemedAt, 0)
        redemptionAmount = c.lenient(.redemptionAmount, 0)
        unitsRetired = c.lenient(.unitsRetired, 0)
        listings = c.lenient(.listings, [])
        unitMint = c.lenient(.unitMint, "")
        docHash = c.lenient(.docHash, "")
        explorer = c.lenient(.explorer, "")
        reports = c.lenient(.reports, [])
        reserve = c.lenient(.reserve, nil as Reserve?)
        trust = c.lenient(.trust, nil as TrustRecord?)
        carbon = c.lenient(.carbon, nil as CarbonValue?)
    }

    var stage: AssetStage {
        switch status {
        case AssetStatus.draft: return .review
        case AssetStatus.offering:
            let now = Wall.now
            if offeringEnd > 0 && now >= offeringEnd { return .closing }
            if offeringStart > 0 && now < offeringStart { return .upcoming }
            return .offering
        case AssetStatus.cancelled: return .cancelled
        case AssetStatus.redeemed: return .redeemed
        default: return .operating
        }
    }

    /// Subscriptions are being taken right now (judged on this device's clock).
    var isOffering: Bool { stage == .offering }
    var isOperating: Bool { stage == .operating }
    /// Units were issued: operating now, or already redeemed.
    var isIssued: Bool { stage == .operating || stage == .redeemed }
    var isRedeemed: Bool { stage == .redeemed }
    /// Units still in existence after retirement.
    var outstanding: Int { max(0, unitsSold - unitsRetired) }
    /// Who verifies, and how many must agree: "검증기관 A, B, C · 2곳 이상".
    var verifierText: String {
        verifiers.isEmpty ? verifier : "\(verifiers.joined(separator: ", ")) · \(quorum)곳 이상 확인"
    }
    var shortMeter: String { meter.count > 10 ? "\(meter.prefix(4))…\(meter.suffix(4))" : meter }

    /// Units issued against the total approved for issuance.
    var soldRatio: Double { totalUnits > 0 ? Double(unitsSold) / Double(totalUnits) : 0 }
    /// Units requested against the units on offer. Above 1 means oversubscribed.
    var subscriptionRatio: Double { totalUnits > 0 ? Double(unitsRequested) / Double(totalUnits) : 0 }
    var minRatio: Double { totalUnits > 0 ? Double(minUnits) / Double(totalUnits) : 0 }
    /// Allocation ratio fixed at the close, when there is one.
    var allocationRatio: Double? { allocDen > 0 ? Double(allocNum) / Double(allocDen) : nil }
    var settledReports: [Report] { reports.filter { $0.status == ReportStatus.settled } }
    var pendingCount: Int { waiting.submitted + waiting.verified + waiting.flagged }
    var supplyMatches: Bool { (mintSupply ?? -1) == outstanding }

    /// Units a subscriber would get for `requested` if the offering closed now.
    func allocation(for requested: Int) -> Int {
        guard unitsRequested > totalUnits, unitsRequested > 0 else { return requested }
        return requested * totalUnits / unitsRequested
    }

    /// Investor payout of one settled period, per unit.
    func perUnit(_ report: Report) -> Double {
        unitsSold > 0 ? Double(report.investorAmount) / Double(unitsSold) : 0
    }

    /// A report over tolerance that is now verified or settled was corrected by the verifier.
    func wasCorrected(_ report: Report) -> Bool {
        report.deviationBps > toleranceBps
            && (report.status == ReportStatus.verified || report.status == ReportStatus.settled)
    }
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
    /// Verifiers who attested so far, with their reference values.
    var attestations: [Attestation]
    /// The meter's signature over this report was checked when it was submitted.
    var meterSigned: Bool
    /// The report was found inflated and part of the operator's bond went to investors.
    var slashed: Bool
    var slashAmount: Int
    var id: Int { index }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        index = try c.decode(Int.self, forKey: .index)
        address = c.lenient(.address, "")
        start = c.lenient(.start, 0)
        end = c.lenient(.end, 0)
        metric = c.lenient(.metric, 0)
        reference = c.lenient(.reference, 0)
        deviationBps = c.lenient(.deviationBps, 0)
        revenue = c.lenient(.revenue, 0)
        investorAmount = c.lenient(.investorAmount, 0)
        status = c.lenient(.status, 0)
        dataUri = c.lenient(.dataUri, "")
        evidenceUri = c.lenient(.evidenceUri, "")
        submittedAt = c.lenient(.submittedAt, 0)
        verifiedAt = c.lenient(.verifiedAt, 0)
        settledAt = c.lenient(.settledAt, 0)
        explorer = c.lenient(.explorer, "")
        attestations = c.lenient(.attestations, [])
        meterSigned = c.lenient(.meterSigned, false)
        slashed = c.lenient(.slashed, false)
        slashAmount = c.lenient(.slashAmount, 0)
    }
}

enum ReportStatus {
    static let submitted = 0
    static let verified = 1
    static let flagged = 2
    static let rejected = 3
    static let settled = 4
}

struct AssetHolders: Codable, Equatable {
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
    var kind: String?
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
    var warn: Bool? = nil
    var text: String? = nil
    var error: String? = nil
    var signature: String? = nil
    var explorer: String? = nil
}

struct AssetTemplate: Codable, Identifiable, Hashable {
    var id: Int
    var label: String
    var name: String
    var totalUnits: Int
}
