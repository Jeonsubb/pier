use anchor_lang::prelude::*;

pub const PRECISION: u128 = 1_000_000_000_000;
pub const BPS_DENOMINATOR: u64 = 10_000;
pub const MAX_SPLITS: usize = 3;

pub const SEED_PLATFORM: &[u8] = b"platform";
pub const SEED_ISSUER: &[u8] = b"issuer";
pub const SEED_INVESTOR: &[u8] = b"investor";
pub const SEED_ASSET: &[u8] = b"asset";
pub const SEED_UNIT_MINT: &[u8] = b"unit_mint";
pub const SEED_PAYOUT_VAULT: &[u8] = b"payout_vault";
pub const SEED_RAISE_VAULT: &[u8] = b"raise_vault";
pub const SEED_POSITION: &[u8] = b"position";
pub const SEED_REPORT: &[u8] = b"report";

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

    pub unit_price: u64,
    pub total_units: u64,
    pub units_sold: u64,
    pub retail_cap_units: u64,
    pub offering_open: bool,
    pub raised: u64,
    pub raise_withdrawn: u64,

    pub verifier: Pubkey,
    pub reporter: Pubkey,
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
    pub reward_debt: u128,
    pub pending: u64,
    pub claimed: u64,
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
    /// Independent reference value attested by the verifier.
    pub reference: u64,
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
