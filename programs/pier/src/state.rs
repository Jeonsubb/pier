use anchor_lang::prelude::*;

pub const PRECISION: u128 = 1_000_000_000_000;
pub const BPS_DENOMINATOR: u64 = 10_000;
pub const MAX_SPLITS: usize = 3;
pub const MAX_DOCS: usize = 5;
pub const MAX_VERIFIERS: usize = 3;
/// What a meter signs for each reported period.
pub const METER_DOMAIN: &[u8] = b"pier-meter-v1";

pub const SEED_PLATFORM: &[u8] = b"platform";
pub const SEED_ISSUER: &[u8] = b"issuer";
pub const SEED_INVESTOR: &[u8] = b"investor";
pub const SEED_ASSET: &[u8] = b"asset";
pub const SEED_UNIT_MINT: &[u8] = b"unit_mint";
pub const SEED_PAYOUT_VAULT: &[u8] = b"payout_vault";
pub const SEED_RAISE_VAULT: &[u8] = b"raise_vault";
pub const SEED_POSITION: &[u8] = b"position";
pub const SEED_REPORT: &[u8] = b"report";
pub const SEED_SUBSCRIPTION: &[u8] = b"subscription";
pub const SEED_LISTING: &[u8] = b"listing";
pub const SEED_RESERVE: &[u8] = b"reserve";
pub const SEED_RESERVE_VAULT: &[u8] = b"reserve_vault";
pub const SEED_SLASH: &[u8] = b"slash";

/// Issuance lifecycle, following the token securities process:
/// documents filed, issuance reviewed by the registrar, subscriptions taken
/// during a fixed period, then allocated and issued, or cancelled and refunded.
pub mod asset_status {
    /// Registered with its documents, waiting for the registrar's review.
    pub const DRAFT: u8 = 0;
    /// Approved; subscriptions are taken during the offering period.
    pub const OFFERING: u8 = 1;
    /// Allocated and issued; performance is reported and paid out.
    pub const ISSUED: u8 = 2;
    /// The minimum was not reached; every subscription is refunded.
    pub const CANCELLED: u8 = 3;
    /// Matured and paid out; units are retired.
    pub const REDEEMED: u8 = 4;
}

/// Kinds of filed documents. Only their hashes go on chain.
pub mod doc_kind {
    pub const REGISTRATION_STATEMENT: u8 = 0; // 증권신고서
    pub const PROSPECTUS: u8 = 1; // 투자설명서
    pub const DUE_DILIGENCE: u8 = 2; // 기초자산 실사·감정 보고서
    pub const TRUST_AGREEMENT: u8 = 3; // 신탁계약서
    pub const OPERATING_AGREEMENT: u8 = 4; // 리스·운영·절감 계약서
}

/// Investor KYC status.
pub mod investor_status {
    pub const NONE: u8 = 0;
    pub const APPROVED: u8 = 1;
    pub const REVOKED: u8 = 2;
}

/// Investor class. Retail investors are subject to a per-asset holding cap.
pub mod investor_class {
    pub const RETAIL: u8 = 0;
    pub const PROFESSIONAL: u8 = 1;
}

/// Lifecycle of a performance report.
pub mod report_status {
    pub const SUBMITTED: u8 = 0;
    pub const VERIFIED: u8 = 1;
    pub const FLAGGED: u8 = 2;
    pub const REJECTED: u8 = 3;
    pub const SETTLED: u8 = 4;
}

#[account]
#[derive(InitSpace)]
pub struct Platform {
    pub admin: Pubkey,
    pub kyc_authority: Pubkey,
    /// Plays the registrar's part: reviews issuance and attests the total supply.
    pub registrar: Pubkey,
    pub asset_count: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct IssuerRecord {
    pub wallet: Pubkey,
    pub approved: bool,
    #[max_len(64)]
    pub name: String,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct InvestorRecord {
    pub wallet: Pubkey,
    pub status: u8,
    pub class: u8,
    pub updated_at: i64,
    pub bump: u8,
}

/// A fixed share of each settled revenue that goes to a named party
/// (for example the asset operator, or a shipowner and a charterer).
#[derive(AnchorSerialize, AnchorDeserialize, Clone, InitSpace)]
pub struct Split {
    pub recipient: Pubkey,
    pub bps: u16,
    pub role: u8,
}

/// A filed document: what it is and the hash of the file.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, InitSpace)]
pub struct Document {
    pub kind: u8,
    pub hash: [u8; 32],
}

#[account]
#[derive(InitSpace)]
pub struct Asset {
    pub id: u64,
    pub issuer: Pubkey,
    /// Asset type code. The on-chain rules are the same for every type;
    /// the type tells off-chain adapters how to verify performance data.
    pub asset_type: u8,
    #[max_len(96)]
    pub name: String,
    #[max_len(96)]
    pub location: String,
    pub doc_hash: [u8; 32],
    #[max_len(160)]
    pub doc_uri: String,

    pub unit_mint: Pubkey,
    pub payout_mint: Pubkey,
    pub payout_vault: Pubkey,
    pub raise_vault: Pubkey,

    #[max_len(MAX_DOCS)]
    pub docs: Vec<Document>,

    pub status: u8,
    pub offering_start: i64,
    pub offering_end: i64,
    /// Below this many units requested, the issuance is cancelled.
    pub min_units: u64,
    pub approved_at: i64,
    pub issued_at: i64,

    pub unit_price: u64,
    /// Units the registrar approved for issuance (the total supply ceiling).
    pub total_units: u64,
    /// Units actually issued.
    pub units_sold: u64,
    /// Per-investor limit for retail investors, on subscription and on holding.
    pub retail_cap_units: u64,
    pub units_requested: u64,
    pub subscriber_count: u32,
    /// Allocation ratio fixed at the close: allocated = requested * num / den.
    pub alloc_num: u64,
    pub alloc_den: u64,
    /// Subscription money not yet allocated or refunded.
    pub escrow: u64,
    /// Money for issued units, which the issuer may take.
    pub raised: u64,
    pub raise_withdrawn: u64,
    pub supply_checked_at: i64,
    pub supply_checks: u32,

    /// Independent verifiers. A report needs `quorum` of them to attest.
    #[max_len(MAX_VERIFIERS)]
    pub verifiers: Vec<Pubkey>,
    pub quorum: u8,
    pub reporter: Pubkey,
    /// The device key of the asset's meter. Every report must carry its signature.
    pub meter: Pubkey,
    /// After this time the issuer may redeem the asset and retire the units.
    pub maturity_at: i64,
    pub redeemed_at: i64,
    pub redemption_amount: u64,
    pub units_retired: u64,
    pub metric_unit: u8,
    pub tolerance_bps: u16,

    pub investor_share_bps: u16,
    #[max_len(MAX_SPLITS)]
    pub splits: Vec<Split>,

    pub acc_per_unit: u128,
    pub report_count: u64,
    /// End of the latest reported period. A new report must start at or after it.
    pub last_period_end: i64,
    pub total_metric_verified: u64,
    /// Grams of CO2 avoided per 1,000 metric units (for example per kWh, or per tonne of fuel).
    pub co2_factor: u64,
    /// CO2 avoided by settled, verified performance, in grams.
    pub total_co2_g: u64,
    pub total_revenue_settled: u64,
    pub total_to_investors: u64,

    pub created_at: i64,
    pub bump: u8,
    pub unit_mint_bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Position {
    pub asset: Pubkey,
    pub investor: Pubkey,
    pub units: u64,
    /// Units under a disposal restriction (pledge, attachment). They cannot be transferred.
    pub locked: u64,
    /// Units offered for sale in a listing. They cannot be transferred elsewhere.
    pub listed: u64,
    pub reward_debt: u128,
    pub pending: u64,
    pub claimed: u64,
    pub bump: u8,
}

/// One verifier's independent reference value for a report.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, InitSpace)]
pub struct Attestation {
    pub verifier: Pubkey,
    pub reference: u64,
}

/// The operator's performance reserve. A share of the operator's cut is
/// withheld at every settlement; when a report is caught over-claiming, part of
/// the reserve goes to the unit holders.
#[account]
#[derive(InitSpace)]
pub struct Reserve {
    pub asset: Pubkey,
    pub vault: Pubkey,
    /// Share of the operator split withheld at each settlement, in basis points.
    pub bps: u16,
    pub balance: u64,
    pub withheld_total: u64,
    pub slashed_total: u64,
    pub released_total: u64,
    pub slash_count: u32,
    pub bump: u8,
    pub vault_bump: u8,
}

/// Marks a report whose over-claim was already charged to the reserve.
#[account]
#[derive(InitSpace)]
pub struct SlashRecord {
    pub asset: Pubkey,
    pub index: u64,
    pub amount: u64,
    pub deviation_bps: u32,
    pub at: i64,
    pub bump: u8,
}

/// A holder's offer to sell units at a fixed price per unit.
#[account]
#[derive(InitSpace)]
pub struct Listing {
    pub asset: Pubkey,
    pub seller: Pubkey,
    pub units: u64,
    pub price: u64,
    pub updated_at: i64,
    pub bump: u8,
}

/// One investor's subscription to one offering. Money waits in escrow until the close.
#[account]
#[derive(InitSpace)]
pub struct Subscription {
    pub asset: Pubkey,
    pub investor: Pubkey,
    pub requested: u64,
    pub paid: u64,
    pub allocated: u64,
    pub refunded: u64,
    pub settled: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Report {
    pub asset: Pubkey,
    pub index: u64,
    pub period_start: i64,
    pub period_end: i64,
    /// Reported performance, in the asset's metric unit (for example Wh generated).
    pub metric: u64,
    /// Revenue for the period, in payout token base units.
    pub revenue: u64,
    pub data_hash: [u8; 32],
    #[max_len(160)]
    pub data_uri: String,

    pub status: u8,
    /// Final reference value, taken from the verifiers' attestations once the quorum is met.
    pub reference: u64,
    #[max_len(MAX_VERIFIERS)]
    pub attestations: Vec<Attestation>,
    /// The meter's signature over this report was checked on submission.
    pub meter_signed: bool,
    pub deviation_bps: u32,
    pub evidence_hash: [u8; 32],
    #[max_len(160)]
    pub evidence_uri: String,

    pub submitted_at: i64,
    pub verified_at: i64,
    pub settled_at: i64,
    pub investor_amount: u64,
    pub bump: u8,
}

impl Position {
    /// Moves everything earned so far into `pending`. Call before changing `units`.
    pub fn accrue(&mut self, acc_per_unit: u128) -> Result<()> {
        let accumulated = (self.units as u128)
            .checked_mul(acc_per_unit)
            .ok_or(crate::PierError::MathOverflow)?
            / PRECISION;
        let earned = accumulated
            .checked_sub(self.reward_debt)
            .ok_or(crate::PierError::MathOverflow)?;
        let earned = u64::try_from(earned).map_err(|_| crate::PierError::MathOverflow)?;
        self.pending = self
            .pending
            .checked_add(earned)
            .ok_or(crate::PierError::MathOverflow)?;
        Ok(())
    }

    /// Resets the debt for the current `units`. Call after changing `units`.
    pub fn sync_debt(&mut self, acc_per_unit: u128) -> Result<()> {
        self.reward_debt = (self.units as u128)
            .checked_mul(acc_per_unit)
            .ok_or(crate::PierError::MathOverflow)?
            / PRECISION;
        Ok(())
    }
}
