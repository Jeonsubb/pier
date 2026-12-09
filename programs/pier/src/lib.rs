#![allow(deprecated)]
#![allow(clippy::result_large_err)]

use anchor_lang::prelude::*;
use anchor_lang::system_program;
use anchor_spl::{
    associated_token::AssociatedToken,
    token_2022::{
        self,
        spl_token_2022::{
            extension::ExtensionType,
            state::{AccountState, Mint as MintState},
        },
        Token2022,
    },
    token_2022_extensions::{
        default_account_state_initialize, permanent_delegate_initialize,
        DefaultAccountStateInitialize, PermanentDelegateInitialize,
    },
    token_interface::{self, Mint, TokenAccount, TokenInterface},
};

pub mod state;
pub use state::*;

use solana_instructions_sysvar::{load_current_index_checked, load_instruction_at_checked};

/// Solana's built-in Ed25519 signature check.
pub const ED25519_PROGRAM_ID: Pubkey = pubkey!("Ed25519SigVerify111111111111111111111111111");
pub const INSTRUCTIONS_SYSVAR_ID: Pubkey = pubkey!("Sysvar1nstructions1111111111111111111111111");

/// The bytes a meter signs for one reported period.
fn meter_message(asset: &Pubkey, start: i64, end: i64, metric: u64, data_hash: &[u8; 32]) -> Vec<u8> {
    let mut m = Vec::with_capacity(METER_DOMAIN.len() + 32 + 8 + 8 + 8 + 32);
    m.extend_from_slice(METER_DOMAIN);
    m.extend_from_slice(asset.as_ref());
    m.extend_from_slice(&start.to_le_bytes());
    m.extend_from_slice(&end.to_le_bytes());
    m.extend_from_slice(&metric.to_le_bytes());
    m.extend_from_slice(data_hash);
    m
}

/// Checks that the instruction right before this one is an Ed25519 signature
/// check, by `meter`, over exactly `message`. The runtime has already verified
/// the signature itself; here we make sure it is the right key and the right bytes.
fn require_meter_signature(ix_sysvar: &AccountInfo, meter: &Pubkey, message: &[u8]) -> Result<()> {
    let current = load_current_index_checked(ix_sysvar)? as usize;
    require!(current > 0, PierError::MeterSignatureMissing);
    let ix = load_instruction_at_checked(current - 1, ix_sysvar)?;
    require!(ix.program_id == ED25519_PROGRAM_ID, PierError::MeterSignatureMissing);
    let d = &ix.data;
    require!(d.len() >= 16 && d[0] == 1, PierError::MeterSignatureMismatch);
    let at = |i: usize| u16::from_le_bytes([d[i], d[i + 1]]);
    let (sig_ix, pk_off, pk_ix, msg_off, msg_len, msg_ix) =
        (at(4), at(6) as usize, at(8), at(10) as usize, at(12) as usize, at(14));
    // All three parts must live inside that same instruction.
    require!(
        sig_ix == u16::MAX && pk_ix == u16::MAX && msg_ix == u16::MAX,
        PierError::MeterSignatureMismatch
    );
    require!(
        d.len() >= pk_off + 32 && d.len() >= msg_off + msg_len,
        PierError::MeterSignatureMismatch
    );
    require!(&d[pk_off..pk_off + 32] == meter.as_ref(), PierError::MeterSignatureMismatch);
    require!(&d[msg_off..msg_off + msg_len] == message, PierError::MeterSignatureMismatch);
    Ok(())
}

declare_id!("FwWBN81X4shn1wL43XVMTetPEB1j8mQUqH1UPJbbKNU3");

#[program]
pub mod pier {
    use super::*;

    // ---------------------------------------------------------------
    // Platform, issuers, investors
    // ---------------------------------------------------------------

    pub fn init_platform(ctx: Context<InitPlatform>, kyc_authority: Pubkey, registrar: Pubkey) -> Result<()> {
        let platform = &mut ctx.accounts.platform;
        platform.admin = ctx.accounts.admin.key();
        platform.kyc_authority = kyc_authority;
        platform.registrar = registrar;
        platform.asset_count = 0;
        platform.bump = ctx.bumps.platform;
        Ok(())
    }

    /// The platform admin screens who may register assets.
    pub fn set_issuer(
        ctx: Context<SetIssuer>,
        wallet: Pubkey,
        approved: bool,
        name: String,
    ) -> Result<()> {
        require!(name.len() <= 64, PierError::StringTooLong);
        let record = &mut ctx.accounts.issuer_record;
        record.wallet = wallet;
        record.approved = approved;
        record.name = name;
        record.bump = ctx.bumps.issuer_record;
        emit!(IssuerSet { wallet, approved });
        Ok(())
    }

    /// The KYC authority records who may hold units, and in which class.
    pub fn set_investor(
        ctx: Context<SetInvestor>,
        wallet: Pubkey,
        status: u8,
        class: u8,
    ) -> Result<()> {
        require!(status <= investor_status::REVOKED, PierError::InvalidArgument);
        require!(class <= investor_class::PROFESSIONAL, PierError::InvalidArgument);
        let record = &mut ctx.accounts.investor_record;
        record.wallet = wallet;
        record.status = status;
        record.class = class;
        record.updated_at = Clock::get()?.unix_timestamp;
        record.bump = ctx.bumps.investor_record;
        emit!(InvestorSet { wallet, status, class });
        Ok(())
    }

    // ---------------------------------------------------------------
    // Asset registration and issuance
    // ---------------------------------------------------------------

    /// Registers an asset and creates its unit token.
    ///
    /// The unit token is a Token-2022 mint whose accounts are frozen by default,
    /// so units can only move through this program, which checks the holder
    /// registry and keeps payout accounting in step. The asset account is also
    /// the permanent delegate, which allows a forced transfer on a court order
    /// or a lost key.
    pub fn create_asset(ctx: Context<CreateAsset>, args: CreateAssetArgs) -> Result<()> {
        require!(args.name.len() <= 96, PierError::StringTooLong);
        require!(args.location.len() <= 96, PierError::StringTooLong);
        require!(args.doc_uri.len() <= 160, PierError::StringTooLong);
        require!(args.total_units > 0, PierError::InvalidArgument);
        require!(args.unit_price > 0, PierError::InvalidArgument);
        require!(args.splits.len() <= MAX_SPLITS, PierError::InvalidArgument);
        require!(args.tolerance_bps as u64 <= BPS_DENOMINATOR, PierError::InvalidArgument);
        require!(args.docs.len() <= MAX_DOCS, PierError::InvalidArgument);
        require!(args.offering_end > args.offering_start, PierError::InvalidArgument);
        require!(
            args.min_units > 0 && args.min_units <= args.total_units,
            PierError::InvalidArgument
        );
        require!(
            !args.verifiers.is_empty() && args.verifiers.len() <= MAX_VERIFIERS,
            PierError::InvalidArgument
        );
        for (i, v) in args.verifiers.iter().enumerate() {
            require!(!args.verifiers[..i].contains(v), PierError::InvalidArgument);
        }
        require!(
            args.quorum >= 1 && args.quorum as usize <= args.verifiers.len(),
            PierError::InvalidArgument
        );
        require!(args.maturity_at > args.offering_end, PierError::InvalidArgument);

        let mut total_bps = args.investor_share_bps as u64;
        for split in args.splits.iter() {
            total_bps = total_bps
                .checked_add(split.bps as u64)
                .ok_or(PierError::MathOverflow)?;
        }
        require!(total_bps == BPS_DENOMINATOR, PierError::SplitsMustSumToWhole);

        let asset_key = ctx.accounts.asset.key();
        let token_program_id = ctx.accounts.token_2022_program.key();

        // Create the unit mint by hand: the extensions must be initialized
        // before the mint itself.
        let space = ExtensionType::try_calculate_account_len::<MintState>(&[
            ExtensionType::DefaultAccountState,
            ExtensionType::PermanentDelegate,
        ])?;
        let lamports = Rent::get()?.minimum_balance(space);
        let mint_bump = ctx.bumps.unit_mint;
        let mint_seeds: &[&[u8]] = &[SEED_UNIT_MINT, asset_key.as_ref(), &[mint_bump]];
        system_program::create_account(
            CpiContext::new_with_signer(
                ctx.accounts.system_program.key(),
                system_program::CreateAccount {
                    from: ctx.accounts.issuer.to_account_info(),
                    to: ctx.accounts.unit_mint.to_account_info(),
                },
                &[mint_seeds],
            ),
            lamports,
            space as u64,
            &token_program_id,
        )?;
        default_account_state_initialize(
            CpiContext::new(
                token_program_id,
                DefaultAccountStateInitialize {
                    token_program_id: ctx.accounts.token_2022_program.to_account_info(),
                    mint: ctx.accounts.unit_mint.to_account_info(),
                },
            ),
            &AccountState::Frozen,
        )?;
        permanent_delegate_initialize(
            CpiContext::new(
                token_program_id,
                PermanentDelegateInitialize {
                    token_program_id: ctx.accounts.token_2022_program.to_account_info(),
                    mint: ctx.accounts.unit_mint.to_account_info(),
                },
            ),
            &asset_key,
        )?;
        token_2022::initialize_mint2(
            CpiContext::new(
                token_program_id,
                token_2022::InitializeMint2 {
                    mint: ctx.accounts.unit_mint.to_account_info(),
                },
            ),
            0,
            &asset_key,
            Some(&asset_key),
        )?;

        let platform = &mut ctx.accounts.platform;
        let asset = &mut ctx.accounts.asset;
        asset.id = platform.asset_count;
        asset.issuer = ctx.accounts.issuer.key();
        asset.asset_type = args.asset_type;
        asset.name = args.name;
        asset.location = args.location;
        asset.doc_hash = args.doc_hash;
        asset.doc_uri = args.doc_uri;
        asset.unit_mint = ctx.accounts.unit_mint.key();
        asset.payout_mint = ctx.accounts.payout_mint.key();
        asset.payout_vault = ctx.accounts.payout_vault.key();
        asset.raise_vault = ctx.accounts.raise_vault.key();
        asset.docs = args.docs;
        asset.status = asset_status::DRAFT;
        asset.offering_start = args.offering_start;
        asset.offering_end = args.offering_end;
        asset.min_units = args.min_units;
        asset.approved_at = 0;
        asset.issued_at = 0;
        asset.unit_price = args.unit_price;
        asset.total_units = args.total_units;
        asset.units_sold = 0;
        asset.retail_cap_units = args.retail_cap_units;
        asset.units_requested = 0;
        asset.subscriber_count = 0;
        asset.alloc_num = 0;
        asset.alloc_den = 0;
        asset.escrow = 0;
        asset.raised = 0;
        asset.raise_withdrawn = 0;
        asset.supply_checked_at = 0;
        asset.supply_checks = 0;
        asset.verifiers = args.verifiers;
        asset.quorum = args.quorum;
        asset.reporter = args.reporter;
        asset.meter = args.meter;
        asset.maturity_at = args.maturity_at;
        asset.redeemed_at = 0;
        asset.redemption_amount = 0;
        asset.units_retired = 0;
        asset.metric_unit = args.metric_unit;
        asset.tolerance_bps = args.tolerance_bps;
        asset.investor_share_bps = args.investor_share_bps;
        asset.splits = args.splits;
        asset.acc_per_unit = 0;
        asset.report_count = 0;
        asset.last_period_end = 0;
        asset.total_metric_verified = 0;
        asset.co2_factor = args.co2_factor;
        asset.total_co2_g = 0;
        asset.total_revenue_settled = 0;
        asset.total_to_investors = 0;
        asset.created_at = Clock::get()?.unix_timestamp;
        asset.bump = ctx.bumps.asset;
        asset.unit_mint_bump = mint_bump;

        platform.asset_count = platform
            .asset_count
            .checked_add(1)
            .ok_or(PierError::MathOverflow)?;

        emit!(AssetCreated {
            asset: asset_key,
            id: asset.id,
            issuer: asset.issuer,
            asset_type: asset.asset_type,
            total_units: asset.total_units,
            unit_price: asset.unit_price,
        });
        Ok(())
    }

    /// The registrar reviews the filing and approves the issuance. This fixes the
    /// total supply ceiling and opens the offering period.
    pub fn approve_issuance(ctx: Context<ApproveIssuance>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let asset = &mut ctx.accounts.asset;
        require!(asset.status == asset_status::DRAFT, PierError::WrongAssetStatus);
        require!(!asset.docs.is_empty(), PierError::MissingDocuments);
        require!(asset.offering_end > now, PierError::InvalidArgument);
        asset.status = asset_status::OFFERING;
        asset.approved_at = now;
        emit!(IssuanceApproved {
            asset: asset.key(),
            total_units: asset.total_units,
            offering_start: asset.offering_start,
            offering_end: asset.offering_end,
        });
        Ok(())
    }

    /// An approved investor subscribes during the offering period. The money
    /// waits in escrow; units are issued only after the close.
    pub fn subscribe(ctx: Context<Subscribe>, units: u64) -> Result<()> {
        require!(units > 0, PierError::InvalidArgument);
        let record = &ctx.accounts.investor_record;
        require!(
            record.status == investor_status::APPROVED,
            PierError::InvestorNotApproved
        );
        let asset = &ctx.accounts.asset;
        require!(asset.status == asset_status::OFFERING, PierError::OfferingClosed);
        let now = Clock::get()?.unix_timestamp;
        require!(
            now >= asset.offering_start && now < asset.offering_end,
            PierError::NotInOfferingWindow
        );
        let requested_after = ctx
            .accounts
            .subscription
            .requested
            .checked_add(units)
            .ok_or(PierError::MathOverflow)?;
        if record.class == investor_class::RETAIL && asset.retail_cap_units > 0 {
            require!(
                requested_after <= asset.retail_cap_units,
                PierError::RetailCapExceeded
            );
        }
        let cost = units
            .checked_mul(asset.unit_price)
            .ok_or(PierError::MathOverflow)?;

        token_interface::transfer_checked(
            CpiContext::new(
                ctx.accounts.payout_token_program.key(),
                token_interface::TransferChecked {
                    from: ctx.accounts.investor_payout.to_account_info(),
                    mint: ctx.accounts.payout_mint.to_account_info(),
                    to: ctx.accounts.raise_vault.to_account_info(),
                    authority: ctx.accounts.investor.to_account_info(),
                },
            ),
            cost,
            ctx.accounts.payout_mint.decimals,
        )?;

        let asset_key = ctx.accounts.asset.key();
        let investor_key = ctx.accounts.investor.key();
        let subscription = &mut ctx.accounts.subscription;
        let first = subscription.investor == Pubkey::default();
        if first {
            subscription.asset = asset_key;
            subscription.investor = investor_key;
            subscription.bump = ctx.bumps.subscription;
        }
        subscription.requested = requested_after;
        subscription.paid = subscription.paid.checked_add(cost).ok_or(PierError::MathOverflow)?;

        let asset = &mut ctx.accounts.asset;
        asset.units_requested = asset
            .units_requested
            .checked_add(units)
            .ok_or(PierError::MathOverflow)?;
        asset.escrow = asset.escrow.checked_add(cost).ok_or(PierError::MathOverflow)?;
        if first {
            asset.subscriber_count = asset.subscriber_count.saturating_add(1);
        }

        emit!(Subscribed {
            asset: asset_key,
            investor: investor_key,
            units,
            cost,
        });
        Ok(())
    }

    /// Anyone may close an offering once its period has ended. If the minimum
    /// was reached the issuance goes ahead, pro rata if oversubscribed;
    /// otherwise it is cancelled and every subscription will be refunded.
    pub fn finalize_offering(ctx: Context<FinalizeOffering>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let asset = &mut ctx.accounts.asset;
        require!(asset.status == asset_status::OFFERING, PierError::WrongAssetStatus);
        require!(now >= asset.offering_end, PierError::OfferingNotEnded);
        let issued = asset.units_requested >= asset.min_units;
        if issued {
            asset.status = asset_status::ISSUED;
            asset.alloc_num = asset.units_requested.min(asset.total_units);
            asset.alloc_den = asset.units_requested;
            asset.issued_at = now;
        } else {
            asset.status = asset_status::CANCELLED;
        }
        emit!(OfferingFinalized {
            asset: asset.key(),
            issued,
            units_requested: asset.units_requested,
            alloc_num: asset.alloc_num,
            alloc_den: asset.alloc_den,
        });
        Ok(())
    }

    /// Settles one subscription after the close: issues the allocated units and
    /// refunds the rest. Anyone may run it for any subscriber. A subscriber who
    /// lost their approval in the meantime is refunded in full.
    pub fn settle_subscription(ctx: Context<SettleSubscription>) -> Result<()> {
        let asset = &ctx.accounts.asset;
        require!(
            asset.status == asset_status::ISSUED || asset.status == asset_status::CANCELLED,
            PierError::WrongAssetStatus
        );
        let subscription = &ctx.accounts.subscription;
        require!(!subscription.settled, PierError::AlreadySettled);

        let still_approved = ctx.accounts.investor_record.status == investor_status::APPROVED;
        let allocated: u64 = if asset.status == asset_status::ISSUED && still_approved && asset.alloc_den > 0 {
            let units = (subscription.requested as u128)
                .checked_mul(asset.alloc_num as u128)
                .ok_or(PierError::MathOverflow)?
                / asset.alloc_den as u128;
            u64::try_from(units).map_err(|_| PierError::MathOverflow)?
        } else {
            0
        };
        let allocated_cost = allocated
            .checked_mul(asset.unit_price)
            .ok_or(PierError::MathOverflow)?;
        let paid = subscription.paid;
        let refund = paid.checked_sub(allocated_cost).ok_or(PierError::MathOverflow)?;

        let id_bytes = asset.id.to_le_bytes();
        let seeds: &[&[u8]] = &[SEED_ASSET, id_bytes.as_ref(), &[asset.bump]];
        let signer = &[seeds];

        if allocated > 0 {
            let token_program_id = ctx.accounts.token_2022_program.key();
            token_interface::thaw_account(CpiContext::new_with_signer(
                token_program_id,
                token_interface::ThawAccount {
                    account: ctx.accounts.investor_units.to_account_info(),
                    mint: ctx.accounts.unit_mint.to_account_info(),
                    authority: ctx.accounts.asset.to_account_info(),
                },
                signer,
            ))?;
            token_interface::mint_to(
                CpiContext::new_with_signer(
                    token_program_id,
                    token_interface::MintTo {
                        mint: ctx.accounts.unit_mint.to_account_info(),
                        to: ctx.accounts.investor_units.to_account_info(),
                        authority: ctx.accounts.asset.to_account_info(),
                    },
                    signer,
                ),
                allocated,
            )?;
            token_interface::freeze_account(CpiContext::new_with_signer(
                token_program_id,
                token_interface::FreezeAccount {
                    account: ctx.accounts.investor_units.to_account_info(),
                    mint: ctx.accounts.unit_mint.to_account_info(),
                    authority: ctx.accounts.asset.to_account_info(),
                },
                signer,
            ))?;
        }
        if refund > 0 {
            token_interface::transfer_checked(
                CpiContext::new_with_signer(
                    ctx.accounts.payout_token_program.key(),
                    token_interface::TransferChecked {
                        from: ctx.accounts.raise_vault.to_account_info(),
                        mint: ctx.accounts.payout_mint.to_account_info(),
                        to: ctx.accounts.investor_payout.to_account_info(),
                        authority: ctx.accounts.asset.to_account_info(),
                    },
                    signer,
                ),
                refund,
                ctx.accounts.payout_mint.decimals,
            )?;
        }

        let acc = ctx.accounts.asset.acc_per_unit;
        let asset_key = ctx.accounts.asset.key();
        let investor_key = ctx.accounts.investor.key();
        if allocated > 0 {
            let position = &mut ctx.accounts.position;
            if position.investor == Pubkey::default() {
                position.asset = asset_key;
                position.investor = investor_key;
                position.bump = ctx.bumps.position;
            }
            position.accrue(acc)?;
            position.units = position.units.checked_add(allocated).ok_or(PierError::MathOverflow)?;
            position.sync_debt(acc)?;
        }

        let subscription = &mut ctx.accounts.subscription;
        subscription.allocated = allocated;
        subscription.refunded = refund;
        subscription.settled = true;
        let requested = subscription.requested;

        let asset = &mut ctx.accounts.asset;
        asset.units_sold = asset.units_sold.checked_add(allocated).ok_or(PierError::MathOverflow)?;
        require!(asset.units_sold <= asset.total_units, PierError::SupplyMismatch);
        asset.raised = asset.raised.checked_add(allocated_cost).ok_or(PierError::MathOverflow)?;
        asset.escrow = asset.escrow.checked_sub(paid).ok_or(PierError::MathOverflow)?;

        emit!(SubscriptionSettled {
            asset: asset_key,
            investor: investor_key,
            requested,
            allocated,
            refund,
        });
        Ok(())
    }

    /// The registrar checks that the tokens in existence match the units the
    /// register says were issued, and records that it did.
    pub fn attest_supply(ctx: Context<AttestSupply>) -> Result<()> {
        let supply = ctx.accounts.unit_mint.supply;
        let now = Clock::get()?.unix_timestamp;
        let asset = &mut ctx.accounts.asset;
        let outstanding = asset
            .units_sold
            .checked_sub(asset.units_retired)
            .ok_or(PierError::MathOverflow)?;
        require!(
            supply == outstanding && asset.units_sold <= asset.total_units,
            PierError::SupplyMismatch
        );
        asset.supply_checked_at = now;
        asset.supply_checks = asset.supply_checks.saturating_add(1);
        emit!(SupplyAttested {
            asset: asset.key(),
            supply,
            total_units: asset.total_units,
            at: now,
        });
        Ok(())
    }

    /// Records a disposal restriction (pledge, attachment) on a holder's units.
    /// Restricted units keep earning but cannot be transferred.
    pub fn set_restriction(
        ctx: Context<SetRestriction>,
        locked_units: u64,
        reason_hash: [u8; 32],
    ) -> Result<()> {
        let position = &mut ctx.accounts.position;
        require!(locked_units <= position.units, PierError::NotEnoughUnits);
        position.locked = locked_units;
        position.listed = position.listed.min(position.units - locked_units);
        emit!(RestrictionSet {
            asset: ctx.accounts.asset.key(),
            investor: position.investor,
            locked_units,
            reason_hash,
        });
        Ok(())
    }

    /// The issuer takes the money raised, to build or buy the asset.
    pub fn withdraw_raise(ctx: Context<WithdrawRaise>, amount: u64) -> Result<()> {
        let asset = &ctx.accounts.asset;
        require!(
            asset.status == asset_status::ISSUED || asset.status == asset_status::REDEEMED,
            PierError::WrongAssetStatus
        );
        let available = asset
            .raised
            .checked_sub(asset.raise_withdrawn)
            .ok_or(PierError::MathOverflow)?;
        require!(amount > 0 && amount <= available, PierError::InvalidArgument);

        let id_bytes = asset.id.to_le_bytes();
        let seeds: &[&[u8]] = &[SEED_ASSET, id_bytes.as_ref(), &[asset.bump]];
        token_interface::transfer_checked(
            CpiContext::new_with_signer(
                ctx.accounts.payout_token_program.key(),
                token_interface::TransferChecked {
                    from: ctx.accounts.raise_vault.to_account_info(),
                    mint: ctx.accounts.payout_mint.to_account_info(),
                    to: ctx.accounts.issuer_payout.to_account_info(),
                    authority: ctx.accounts.asset.to_account_info(),
                },
                &[seeds],
            ),
            amount,
            ctx.accounts.payout_mint.decimals,
        )?;
        let asset = &mut ctx.accounts.asset;
        asset.raise_withdrawn = asset
            .raise_withdrawn
            .checked_add(amount)
            .ok_or(PierError::MathOverflow)?;
        Ok(())
    }

    /// Moves units between two approved holders. This is the only way units move.
    pub fn transfer_units(ctx: Context<TransferUnits>, units: u64) -> Result<()> {
        require!(units > 0, PierError::InvalidArgument);
        require!(
            ctx.accounts.from_record.status == investor_status::APPROVED,
            PierError::InvestorNotApproved
        );
        let to_record = &ctx.accounts.to_record;
        require!(
            to_record.status == investor_status::APPROVED,
            PierError::InvestorNotApproved
        );
        require!(
            ctx.accounts.from_position.units >= units,
            PierError::NotEnoughUnits
        );
        require!(
            ctx.accounts.asset.status == asset_status::ISSUED,
            PierError::WrongAssetStatus
        );
        let from = &ctx.accounts.from_position;
        require!(from.units - from.locked >= units, PierError::UnitsLocked);
        require!(
            from.units - from.locked - from.listed.min(from.units - from.locked) >= units,
            PierError::UnitsListed
        );
        let asset = &ctx.accounts.asset;
        let to_after = ctx
            .accounts
            .to_position
            .units
            .checked_add(units)
            .ok_or(PierError::MathOverflow)?;
        if to_record.class == investor_class::RETAIL && asset.retail_cap_units > 0 {
            require!(to_after <= asset.retail_cap_units, PierError::RetailCapExceeded);
        }

        let id_bytes = asset.id.to_le_bytes();
        let seeds: &[&[u8]] = &[SEED_ASSET, id_bytes.as_ref(), &[asset.bump]];
        let signer = &[seeds];
        let token_program_id = ctx.accounts.token_2022_program.key();

        for account in [
            ctx.accounts.from_units.to_account_info(),
            ctx.accounts.to_units.to_account_info(),
        ] {
            token_interface::thaw_account(CpiContext::new_with_signer(
                token_program_id,
                token_interface::ThawAccount {
                    account,
                    mint: ctx.accounts.unit_mint.to_account_info(),
                    authority: ctx.accounts.asset.to_account_info(),
                },
                signer,
            ))?;
        }
        token_interface::transfer_checked(
            CpiContext::new(
                token_program_id,
                token_interface::TransferChecked {
                    from: ctx.accounts.from_units.to_account_info(),
                    mint: ctx.accounts.unit_mint.to_account_info(),
                    to: ctx.accounts.to_units.to_account_info(),
                    authority: ctx.accounts.from.to_account_info(),
                },
            ),
            units,
            0,
        )?;
        for account in [
            ctx.accounts.from_units.to_account_info(),
            ctx.accounts.to_units.to_account_info(),
        ] {
            token_interface::freeze_account(CpiContext::new_with_signer(
                token_program_id,
                token_interface::FreezeAccount {
                    account,
                    mint: ctx.accounts.unit_mint.to_account_info(),
                    authority: ctx.accounts.asset.to_account_info(),
                },
                signer,
            ))?;
        }

        let acc = asset.acc_per_unit;
        let asset_key = asset.key();
        let from_key = ctx.accounts.from.key();
        let to_key = ctx.accounts.to.key();

        let from_position = &mut ctx.accounts.from_position;
        from_position.accrue(acc)?;
        from_position.units = from_position
            .units
            .checked_sub(units)
            .ok_or(PierError::MathOverflow)?;
        from_position.sync_debt(acc)?;

        let to_position = &mut ctx.accounts.to_position;
        if to_position.investor == Pubkey::default() {
            to_position.asset = asset_key;
            to_position.investor = to_key;
            to_position.bump = ctx.bumps.to_position;
        }
        to_position.accrue(acc)?;
        to_position.units = to_after;
        to_position.sync_debt(acc)?;

        emit!(UnitsTransferred {
            asset: asset_key,
            from: from_key,
            to: to_key,
            units,
            forced: false,
        });
        Ok(())
    }

    /// Moves units without the holder's signature, using the permanent delegate.
    /// Reserved for the platform admin, with a reference to the legal ground.
    pub fn force_transfer(
        ctx: Context<ForceTransfer>,
        units: u64,
        reason_hash: [u8; 32],
    ) -> Result<()> {
        require!(units > 0, PierError::InvalidArgument);
        require!(
            ctx.accounts.to_record.status == investor_status::APPROVED,
            PierError::InvestorNotApproved
        );
        require!(
            ctx.accounts.from_position.units >= units,
            PierError::NotEnoughUnits
        );
        let asset = &ctx.accounts.asset;
        let id_bytes = asset.id.to_le_bytes();
        let seeds: &[&[u8]] = &[SEED_ASSET, id_bytes.as_ref(), &[asset.bump]];
        let signer = &[seeds];
        let token_program_id = ctx.accounts.token_2022_program.key();

        for account in [
            ctx.accounts.from_units.to_account_info(),
            ctx.accounts.to_units.to_account_info(),
        ] {
            token_interface::thaw_account(CpiContext::new_with_signer(
                token_program_id,
                token_interface::ThawAccount {
                    account,
                    mint: ctx.accounts.unit_mint.to_account_info(),
                    authority: ctx.accounts.asset.to_account_info(),
                },
                signer,
            ))?;
        }
        token_interface::transfer_checked(
            CpiContext::new_with_signer(
                token_program_id,
                token_interface::TransferChecked {
                    from: ctx.accounts.from_units.to_account_info(),
                    mint: ctx.accounts.unit_mint.to_account_info(),
                    to: ctx.accounts.to_units.to_account_info(),
                    authority: ctx.accounts.asset.to_account_info(),
                },
                signer,
            ),
            units,
            0,
        )?;
        for account in [
            ctx.accounts.from_units.to_account_info(),
            ctx.accounts.to_units.to_account_info(),
        ] {
            token_interface::freeze_account(CpiContext::new_with_signer(
                token_program_id,
                token_interface::FreezeAccount {
                    account,
                    mint: ctx.accounts.unit_mint.to_account_info(),
                    authority: ctx.accounts.asset.to_account_info(),
                },
                signer,
            ))?;
        }

        let acc = asset.acc_per_unit;
        let asset_key = asset.key();
        let from_key = ctx.accounts.from.key();
        let to_key = ctx.accounts.to.key();

        let from_position = &mut ctx.accounts.from_position;
        from_position.accrue(acc)?;
        from_position.units = from_position
            .units
            .checked_sub(units)
            .ok_or(PierError::MathOverflow)?;
        from_position.sync_debt(acc)?;
        from_position.locked = from_position.locked.min(from_position.units);
        from_position.listed = from_position.listed.min(from_position.units - from_position.locked);

        let to_position = &mut ctx.accounts.to_position;
        if to_position.investor == Pubkey::default() {
            to_position.asset = asset_key;
            to_position.investor = to_key;
            to_position.bump = ctx.bumps.to_position;
        }
        to_position.accrue(acc)?;
        to_position.units = to_position
            .units
            .checked_add(units)
            .ok_or(PierError::MathOverflow)?;
        to_position.sync_debt(acc)?;

        emit!(UnitsTransferred {
            asset: asset_key,
            from: from_key,
            to: to_key,
            units,
            forced: true,
        });
        emit!(ForcedTransferReason {
            asset: asset_key,
            reason_hash,
        });
        Ok(())
    }

    // ---------------------------------------------------------------
    // Performance reports: submit, verify, settle
    // ---------------------------------------------------------------

    /// The asset's data source reports one period of performance and revenue.
    ///
    /// A period can be reported only after it has ended, and periods must not
    /// overlap, so the same day or voyage cannot be reported twice.
    pub fn submit_report(ctx: Context<SubmitReport>, args: SubmitReportArgs) -> Result<()> {
        require!(args.data_uri.len() <= 160, PierError::StringTooLong);
        require!(args.period_end > args.period_start, PierError::InvalidArgument);
        let now = Clock::get()?.unix_timestamp;
        require!(args.period_end <= now, PierError::PeriodNotOver);
        let message = meter_message(
            &ctx.accounts.asset.key(),
            args.period_start,
            args.period_end,
            args.metric,
            &args.data_hash,
        );
        require_meter_signature(&ctx.accounts.instructions, &ctx.accounts.asset.meter, &message)?;
        let asset = &mut ctx.accounts.asset;
        require!(asset.status == asset_status::ISSUED, PierError::WrongAssetStatus);
        require!(
            args.period_start >= asset.last_period_end,
            PierError::PeriodOverlaps
        );
        let report = &mut ctx.accounts.report;
        report.asset = asset.key();
        report.index = asset.report_count;
        report.period_start = args.period_start;
        report.period_end = args.period_end;
        report.metric = args.metric;
        report.revenue = args.revenue;
        report.data_hash = args.data_hash;
        report.data_uri = args.data_uri;
        report.status = report_status::SUBMITTED;
        report.reference = 0;
        report.attestations = Vec::new();
        report.meter_signed = true;
        report.deviation_bps = 0;
        report.evidence_hash = [0u8; 32];
        report.evidence_uri = String::new();
        report.submitted_at = now;
        report.verified_at = 0;
        report.settled_at = 0;
        report.investor_amount = 0;
        report.bump = ctx.bumps.report;

        asset.last_period_end = args.period_end;
        asset.report_count = asset
            .report_count
            .checked_add(1)
            .ok_or(PierError::MathOverflow)?;

        emit!(ReportSubmitted {
            asset: report.asset,
            index: report.index,
            metric: report.metric,
            revenue: report.revenue,
        });
        Ok(())
    }

    /// A verifier attests an independent reference value. Once `quorum`
    /// verifiers have attested, the program takes the median as the reference
    /// and compares it with the reported value: within tolerance the report is
    /// verified, otherwise it is flagged and cannot be settled until resolved.
    pub fn verify_report(
        ctx: Context<VerifyReport>,
        reference: u64,
        evidence_hash: [u8; 32],
        evidence_uri: String,
    ) -> Result<()> {
        require!(evidence_uri.len() <= 160, PierError::StringTooLong);
        require!(reference > 0, PierError::InvalidArgument);
        let signer = ctx.accounts.verifier.key();
        let asset = &ctx.accounts.asset;
        require!(asset.verifiers.contains(&signer), PierError::NotAVerifier);
        let quorum = asset.quorum as usize;
        let tolerance = asset.tolerance_bps as u32;
        let report = &mut ctx.accounts.report;
        require!(
            report.status == report_status::SUBMITTED,
            PierError::WrongReportStatus
        );
        require!(
            !report.attestations.iter().any(|a| a.verifier == signer),
            PierError::AlreadyAttested
        );
        report.attestations.push(Attestation { verifier: signer, reference });
        report.evidence_hash = evidence_hash;
        report.evidence_uri = evidence_uri;
        let count = report.attestations.len();
        emit!(ReportAttested {
            asset: report.asset,
            index: report.index,
            verifier: signer,
            reference,
            count: count as u8,
            quorum: quorum as u8,
        });
        if count < quorum {
            return Ok(());
        }

        let mut refs: Vec<u64> = report.attestations.iter().map(|a| a.reference).collect();
        refs.sort_unstable();
        let reference = refs[(refs.len() - 1) / 2];
        let diff = report.metric.abs_diff(reference) as u128;
        let deviation = diff
            .checked_mul(BPS_DENOMINATOR as u128)
            .ok_or(PierError::MathOverflow)?
            / reference as u128;
        let deviation_bps = u32::try_from(deviation).unwrap_or(u32::MAX);

        report.reference = reference;
        report.deviation_bps = deviation_bps;
        report.verified_at = Clock::get()?.unix_timestamp;
        report.status = if deviation_bps <= tolerance {
            report_status::VERIFIED
        } else {
            report_status::FLAGGED
        };

        emit!(ReportVerified {
            asset: report.asset,
            index: report.index,
            reference,
            deviation_bps,
            status: report.status,
        });
        Ok(())
    }

    /// Verifiers close a flagged report: either reject it, or accept it with
    /// corrected figures. A quorum of verifiers must sign the same transaction;
    /// the extra signers come as remaining accounts.
    pub fn resolve_report<'info>(
        ctx: Context<'info, VerifyReport<'info>>,
        approve: bool,
        adjusted_metric: u64,
        adjusted_revenue: u64,
        evidence_hash: [u8; 32],
    ) -> Result<()> {
        let asset_verifiers = ctx.accounts.asset.verifiers.clone();
        let mut signed: Vec<Pubkey> = vec![ctx.accounts.verifier.key()];
        for account in ctx.remaining_accounts.iter() {
            if account.is_signer && !signed.contains(account.key) {
                signed.push(*account.key);
            }
        }
        let agreeing = signed.iter().filter(|k| asset_verifiers.contains(k)).count();
        require!(
            asset_verifiers.contains(&ctx.accounts.verifier.key()),
            PierError::NotAVerifier
        );
        require!(agreeing >= ctx.accounts.asset.quorum as usize, PierError::QuorumNotMet);

        let report = &mut ctx.accounts.report;
        require!(
            report.status == report_status::FLAGGED,
            PierError::WrongReportStatus
        );
        if approve {
            report.metric = adjusted_metric;
            report.revenue = adjusted_revenue;
            report.status = report_status::VERIFIED;
        } else {
            report.status = report_status::REJECTED;
            // If the rejected report is the latest one, free its period so a
            // corrected report can be submitted for it.
            let asset = &mut ctx.accounts.asset;
            if asset.last_period_end == report.period_end {
                asset.last_period_end = report.period_start;
            }
        }
        report.evidence_hash = evidence_hash;
        report.verified_at = Clock::get()?.unix_timestamp;

        emit!(ReportResolved {
            asset: report.asset,
            index: report.index,
            approved: approve,
            metric: report.metric,
            revenue: report.revenue,
        });
        Ok(())
    }

    /// The issuer pays in the revenue of a verified report. Fixed shares go to
    /// the named parties, and the investors' share is credited to all units.
    ///
    /// Remaining accounts: one payout token account per split, in order, each
    /// owned by that split's recipient. If the asset has a performance reserve,
    /// the reserve and its vault follow, and part of the operator's cut is
    /// withheld into it.
    pub fn settle_report<'info>(ctx: Context<'info, SettleReport<'info>>) -> Result<()> {
        let asset = &ctx.accounts.asset;
        let report = &ctx.accounts.report;
        require!(
            report.status == report_status::VERIFIED,
            PierError::WrongReportStatus
        );
        require!(asset.units_sold > 0, PierError::NoUnitsOutstanding);
        let split_count = asset.splits.len();
        let with_reserve = ctx.remaining_accounts.len() == split_count + 2;
        require!(
            ctx.remaining_accounts.len() == split_count || with_reserve,
            PierError::SplitAccountsMismatch
        );
        let asset_key = asset.key();

        // The reserve, when present, must belong to this asset.
        let mut reserve_state: Option<Reserve> = None;
        if with_reserve {
            let info = &ctx.remaining_accounts[split_count];
            require_keys_eq!(*info.owner, crate::ID, PierError::ReserveMismatch);
            let data = info.try_borrow_data()?;
            let reserve = Reserve::try_deserialize(&mut &data[..])?;
            require_keys_eq!(reserve.asset, asset_key, PierError::ReserveMismatch);
            require_keys_eq!(
                reserve.vault,
                ctx.remaining_accounts[split_count + 1].key(),
                PierError::ReserveMismatch
            );
            reserve_state = Some(reserve);
        }
        // The operator split: role 0, otherwise the first one.
        let operator_index = asset.splits.iter().position(|s| s.role == 0).unwrap_or(0);

        let revenue = report.revenue;
        let decimals = ctx.accounts.payout_mint.decimals;
        let payout_program_id = ctx.accounts.payout_token_program.key();
        let mut paid_to_parties: u64 = 0;
        let mut withheld: u64 = 0;

        for (i, (split, account_info)) in asset
            .splits
            .iter()
            .zip(ctx.remaining_accounts.iter().take(split_count))
            .enumerate()
        {
            let token_account = InterfaceAccount::<TokenAccount>::try_from(account_info)?;
            require_keys_eq!(token_account.owner, split.recipient, PierError::SplitAccountsMismatch);
            require_keys_eq!(token_account.mint, asset.payout_mint, PierError::SplitAccountsMismatch);
            let amount = (revenue as u128)
                .checked_mul(split.bps as u128)
                .ok_or(PierError::MathOverflow)?
                / BPS_DENOMINATOR as u128;
            let amount = u64::try_from(amount).map_err(|_| PierError::MathOverflow)?;
            let keep = match (&reserve_state, i == operator_index) {
                (Some(reserve), true) => {
                    let k = (amount as u128)
                        .checked_mul(reserve.bps as u128)
                        .ok_or(PierError::MathOverflow)?
                        / BPS_DENOMINATOR as u128;
                    u64::try_from(k).map_err(|_| PierError::MathOverflow)?
                }
                _ => 0,
            };
            let pay = amount - keep;
            if pay > 0 {
                token_interface::transfer_checked(
                    CpiContext::new(
                        payout_program_id,
                        token_interface::TransferChecked {
                            from: ctx.accounts.payer_payout.to_account_info(),
                            mint: ctx.accounts.payout_mint.to_account_info(),
                            to: account_info.clone(),
                            authority: ctx.accounts.issuer.to_account_info(),
                        },
                    ),
                    pay,
                    decimals,
                )?;
            }
            if keep > 0 {
                token_interface::transfer_checked(
                    CpiContext::new(
                        payout_program_id,
                        token_interface::TransferChecked {
                            from: ctx.accounts.payer_payout.to_account_info(),
                            mint: ctx.accounts.payout_mint.to_account_info(),
                            to: ctx.remaining_accounts[split_count + 1].clone(),
                            authority: ctx.accounts.issuer.to_account_info(),
                        },
                    ),
                    keep,
                    decimals,
                )?;
                withheld = keep;
            }
            paid_to_parties = paid_to_parties
                .checked_add(amount)
                .ok_or(PierError::MathOverflow)?;
        }

        // Whatever is left after the fixed shares belongs to the unit holders.
        let investor_amount = revenue
            .checked_sub(paid_to_parties)
            .ok_or(PierError::MathOverflow)?;
        if investor_amount > 0 {
            token_interface::transfer_checked(
                CpiContext::new(
                    payout_program_id,
                    token_interface::TransferChecked {
                        from: ctx.accounts.payer_payout.to_account_info(),
                        mint: ctx.accounts.payout_mint.to_account_info(),
                        to: ctx.accounts.payout_vault.to_account_info(),
                        authority: ctx.accounts.issuer.to_account_info(),
                    },
                ),
                investor_amount,
                decimals,
            )?;
        }

        let now = Clock::get()?.unix_timestamp;
        let metric = report.metric;
        let report_index = report.index;

        if let Some(mut reserve) = reserve_state {
            reserve.balance = reserve.balance.checked_add(withheld).ok_or(PierError::MathOverflow)?;
            reserve.withheld_total = reserve
                .withheld_total
                .checked_add(withheld)
                .ok_or(PierError::MathOverflow)?;
            let info = &ctx.remaining_accounts[split_count];
            require!(info.is_writable, PierError::ReserveMismatch);
            let mut data = info.try_borrow_mut_data()?;
            reserve.try_serialize(&mut &mut data[..])?;
            emit!(ReserveWithheld {
                asset: asset_key,
                index: report_index,
                amount: withheld,
                balance: reserve.balance,
            });
        }

        let asset = &mut ctx.accounts.asset;
        let increment = (investor_amount as u128)
            .checked_mul(PRECISION)
            .ok_or(PierError::MathOverflow)?
            / asset.units_sold as u128;
        asset.acc_per_unit = asset
            .acc_per_unit
            .checked_add(increment)
            .ok_or(PierError::MathOverflow)?;
        asset.total_metric_verified = asset
            .total_metric_verified
            .checked_add(metric)
            .ok_or(PierError::MathOverflow)?;
        let co2 = (metric as u128)
            .checked_mul(asset.co2_factor as u128)
            .ok_or(PierError::MathOverflow)?
            / 1_000;
        asset.total_co2_g = asset
            .total_co2_g
            .checked_add(u64::try_from(co2).map_err(|_| PierError::MathOverflow)?)
            .ok_or(PierError::MathOverflow)?;
        asset.total_revenue_settled = asset
            .total_revenue_settled
            .checked_add(revenue)
            .ok_or(PierError::MathOverflow)?;
        asset.total_to_investors = asset
            .total_to_investors
            .checked_add(investor_amount)
            .ok_or(PierError::MathOverflow)?;

        let report = &mut ctx.accounts.report;
        report.status = report_status::SETTLED;
        report.settled_at = now;
        report.investor_amount = investor_amount;

        emit!(ReportSettled {
            asset: asset_key,
            index: report_index,
            revenue,
            investor_amount,
        });
        Ok(())
    }

    // ---------------------------------------------------------------
    // Operator performance reserve
    // ---------------------------------------------------------------

    /// The issuer opens a performance reserve for the asset. From then on
    /// `bps` of the operator's cut is withheld at every settlement.
    pub fn init_reserve(ctx: Context<InitReserve>, bps: u16) -> Result<()> {
        require!(bps as u64 <= BPS_DENOMINATOR, PierError::InvalidArgument);
        let status = ctx.accounts.asset.status;
        require!(
            status == asset_status::DRAFT || status == asset_status::OFFERING || status == asset_status::ISSUED,
            PierError::WrongAssetStatus
        );
        let reserve = &mut ctx.accounts.reserve;
        reserve.asset = ctx.accounts.asset.key();
        reserve.vault = ctx.accounts.reserve_vault.key();
        reserve.bps = bps;
        reserve.balance = 0;
        reserve.withheld_total = 0;
        reserve.slashed_total = 0;
        reserve.released_total = 0;
        reserve.slash_count = 0;
        reserve.bump = ctx.bumps.reserve;
        reserve.vault_bump = ctx.bumps.reserve_vault;
        emit!(ReserveInitialized {
            asset: reserve.asset,
            bps,
        });
        Ok(())
    }

    /// Anyone may charge a caught over-claim to the reserve: a rejected
    /// report, or one that was over tolerance and had to be corrected. The
    /// penalty is about the over-claimed amount, capped by the reserve, and is
    /// credited to all outstanding units. Once per report.
    pub fn slash_reserve(ctx: Context<SlashReserve>, index: u64) -> Result<()> {
        let asset = &ctx.accounts.asset;
        let report = &ctx.accounts.report;
        require!(report.index == index, PierError::InvalidArgument);
        let over = report.deviation_bps > asset.tolerance_bps as u32 && report.verified_at > 0;
        let caught = report.status == report_status::REJECTED
            || (over
                && (report.status == report_status::VERIFIED || report.status == report_status::SETTLED));
        require!(caught, PierError::NotSlashable);
        let outstanding = asset
            .units_sold
            .checked_sub(asset.units_retired)
            .ok_or(PierError::MathOverflow)?;
        require!(outstanding > 0, PierError::NoUnitsOutstanding);
        let reserve = &ctx.accounts.reserve;
        let share = report.deviation_bps.min(BPS_DENOMINATOR as u32) as u128;
        let overclaim = (report.revenue as u128)
            .checked_mul(share)
            .ok_or(PierError::MathOverflow)?
            / BPS_DENOMINATOR as u128;
        let amount = u64::try_from(overclaim)
            .map_err(|_| PierError::MathOverflow)?
            .min(reserve.balance);
        require!(amount > 0, PierError::NothingToSlash);

        let id_bytes = asset.id.to_le_bytes();
        let seeds: &[&[u8]] = &[SEED_ASSET, id_bytes.as_ref(), &[asset.bump]];
        token_interface::transfer_checked(
            CpiContext::new_with_signer(
                ctx.accounts.payout_token_program.key(),
                token_interface::TransferChecked {
                    from: ctx.accounts.reserve_vault.to_account_info(),
                    mint: ctx.accounts.payout_mint.to_account_info(),
                    to: ctx.accounts.payout_vault.to_account_info(),
                    authority: ctx.accounts.asset.to_account_info(),
                },
                &[seeds],
            ),
            amount,
            ctx.accounts.payout_mint.decimals,
        )?;

        let now = Clock::get()?.unix_timestamp;
        let deviation_bps = ctx.accounts.report.deviation_bps;
        let asset_key = ctx.accounts.asset.key();
        let asset = &mut ctx.accounts.asset;
        let increment = (amount as u128)
            .checked_mul(PRECISION)
            .ok_or(PierError::MathOverflow)?
            / outstanding as u128;
        asset.acc_per_unit = asset.acc_per_unit.checked_add(increment).ok_or(PierError::MathOverflow)?;
        asset.total_to_investors = asset
            .total_to_investors
            .checked_add(amount)
            .ok_or(PierError::MathOverflow)?;

        let reserve = &mut ctx.accounts.reserve;
        reserve.balance -= amount;
        reserve.slashed_total = reserve.slashed_total.checked_add(amount).ok_or(PierError::MathOverflow)?;
        reserve.slash_count = reserve.slash_count.saturating_add(1);

        let record = &mut ctx.accounts.slash_record;
        record.asset = asset_key;
        record.index = index;
        record.amount = amount;
        record.deviation_bps = deviation_bps;
        record.at = now;
        record.bump = ctx.bumps.slash_record;

        emit!(ReserveSlashed {
            asset: asset_key,
            index,
            amount,
            balance: reserve.balance,
        });
        Ok(())
    }

    /// After redemption the issuer takes back what is left in the reserve.
    pub fn release_reserve(ctx: Context<ReleaseReserve>) -> Result<()> {
        let asset = &ctx.accounts.asset;
        require!(asset.status == asset_status::REDEEMED, PierError::WrongAssetStatus);
        let amount = ctx.accounts.reserve.balance;
        if amount > 0 {
            let id_bytes = asset.id.to_le_bytes();
            let seeds: &[&[u8]] = &[SEED_ASSET, id_bytes.as_ref(), &[asset.bump]];
            token_interface::transfer_checked(
                CpiContext::new_with_signer(
                    ctx.accounts.payout_token_program.key(),
                    token_interface::TransferChecked {
                        from: ctx.accounts.reserve_vault.to_account_info(),
                        mint: ctx.accounts.payout_mint.to_account_info(),
                        to: ctx.accounts.issuer_payout.to_account_info(),
                        authority: ctx.accounts.asset.to_account_info(),
                    },
                    &[seeds],
                ),
                amount,
                ctx.accounts.payout_mint.decimals,
            )?;
        }
        let reserve = &mut ctx.accounts.reserve;
        reserve.balance = 0;
        reserve.released_total = reserve.released_total.checked_add(amount).ok_or(PierError::MathOverflow)?;
        emit!(ReserveReleased {
            asset: reserve.asset,
            amount,
        });
        Ok(())
    }

    // ---------------------------------------------------------------
    // Trading between approved holders (delivery versus payment)
    // ---------------------------------------------------------------

    /// A holder offers units for sale at a fixed price per unit. The units stay
    /// in the holder's account but cannot be moved elsewhere while listed.
    pub fn list_units(ctx: Context<ListUnits>, units: u64, price: u64) -> Result<()> {
        require!(units > 0 && price > 0, PierError::InvalidArgument);
        require!(
            ctx.accounts.asset.status == asset_status::ISSUED,
            PierError::WrongAssetStatus
        );
        require!(
            ctx.accounts.seller_record.status == investor_status::APPROVED,
            PierError::InvestorNotApproved
        );
        let position = &mut ctx.accounts.position;
        let free = position.units - position.locked.min(position.units) - position.listed;
        require!(units <= free, PierError::NotEnoughUnits);
        position.listed = position.listed.checked_add(units).ok_or(PierError::MathOverflow)?;

        let listing = &mut ctx.accounts.listing;
        if listing.seller == Pubkey::default() {
            listing.asset = ctx.accounts.asset.key();
            listing.seller = ctx.accounts.seller.key();
            listing.bump = ctx.bumps.listing;
        }
        listing.units = listing.units.checked_add(units).ok_or(PierError::MathOverflow)?;
        listing.price = price;
        listing.updated_at = Clock::get()?.unix_timestamp;
        emit!(Listed {
            asset: listing.asset,
            seller: listing.seller,
            units: listing.units,
            price,
        });
        Ok(())
    }

    /// The seller withdraws the listing.
    pub fn cancel_listing(ctx: Context<CancelListing>) -> Result<()> {
        let units = ctx.accounts.listing.units;
        let position = &mut ctx.accounts.position;
        position.listed = position.listed.saturating_sub(units);
        emit!(ListingCancelled {
            asset: ctx.accounts.asset.key(),
            seller: ctx.accounts.seller.key(),
            units,
        });
        Ok(())
    }

    /// An approved investor buys from a listing. Payment and units move in the
    /// same instruction, so either both happen or neither does. The asset, as
    /// permanent delegate, moves the units the seller listed.
    pub fn buy_listing(ctx: Context<BuyListing>, units: u64, max_price: u64) -> Result<()> {
        require!(units > 0, PierError::InvalidArgument);
        let asset = &ctx.accounts.asset;
        require!(asset.status == asset_status::ISSUED, PierError::WrongAssetStatus);
        require!(
            ctx.accounts.buyer.key() != ctx.accounts.seller.key(),
            PierError::SelfTrade
        );
        let buyer_record = &ctx.accounts.buyer_record;
        require!(
            buyer_record.status == investor_status::APPROVED,
            PierError::InvestorNotApproved
        );
        require!(
            ctx.accounts.seller_record.status == investor_status::APPROVED,
            PierError::InvestorNotApproved
        );
        let listing = &ctx.accounts.listing;
        require!(listing.price <= max_price, PierError::PriceTooHigh);
        require!(
            units <= listing.units && units <= ctx.accounts.seller_position.listed,
            PierError::NotEnoughUnits
        );
        let buyer_after = ctx
            .accounts
            .buyer_position
            .units
            .checked_add(units)
            .ok_or(PierError::MathOverflow)?;
        if buyer_record.class == investor_class::RETAIL && asset.retail_cap_units > 0 {
            require!(buyer_after <= asset.retail_cap_units, PierError::RetailCapExceeded);
        }
        let price = listing.price;
        let amount = units.checked_mul(price).ok_or(PierError::MathOverflow)?;

        // Payment: buyer to seller.
        token_interface::transfer_checked(
            CpiContext::new(
                ctx.accounts.payout_token_program.key(),
                token_interface::TransferChecked {
                    from: ctx.accounts.buyer_payout.to_account_info(),
                    mint: ctx.accounts.payout_mint.to_account_info(),
                    to: ctx.accounts.seller_payout.to_account_info(),
                    authority: ctx.accounts.buyer.to_account_info(),
                },
            ),
            amount,
            ctx.accounts.payout_mint.decimals,
        )?;

        // Delivery: seller to buyer, by the asset as permanent delegate.
        let id_bytes = asset.id.to_le_bytes();
        let seeds: &[&[u8]] = &[SEED_ASSET, id_bytes.as_ref(), &[asset.bump]];
        let signer = &[seeds];
        let token_program_id = ctx.accounts.token_2022_program.key();
        for account in [
            ctx.accounts.seller_units.to_account_info(),
            ctx.accounts.buyer_units.to_account_info(),
        ] {
            token_interface::thaw_account(CpiContext::new_with_signer(
                token_program_id,
                token_interface::ThawAccount {
                    account,
                    mint: ctx.accounts.unit_mint.to_account_info(),
                    authority: ctx.accounts.asset.to_account_info(),
                },
                signer,
            ))?;
        }
        token_interface::transfer_checked(
            CpiContext::new_with_signer(
                token_program_id,
                token_interface::TransferChecked {
                    from: ctx.accounts.seller_units.to_account_info(),
                    mint: ctx.accounts.unit_mint.to_account_info(),
                    to: ctx.accounts.buyer_units.to_account_info(),
                    authority: ctx.accounts.asset.to_account_info(),
                },
                signer,
            ),
            units,
            0,
        )?;
        for account in [
            ctx.accounts.seller_units.to_account_info(),
            ctx.accounts.buyer_units.to_account_info(),
        ] {
            token_interface::freeze_account(CpiContext::new_with_signer(
                token_program_id,
                token_interface::FreezeAccount {
                    account,
                    mint: ctx.accounts.unit_mint.to_account_info(),
                    authority: ctx.accounts.asset.to_account_info(),
                },
                signer,
            ))?;
        }

        let acc = ctx.accounts.asset.acc_per_unit;
        let asset_key = ctx.accounts.asset.key();
        let seller_key = ctx.accounts.seller.key();
        let buyer_key = ctx.accounts.buyer.key();
        let seller_position = &mut ctx.accounts.seller_position;
        seller_position.accrue(acc)?;
        seller_position.units = seller_position.units.checked_sub(units).ok_or(PierError::MathOverflow)?;
        seller_position.listed = seller_position.listed.checked_sub(units).ok_or(PierError::MathOverflow)?;
        seller_position.sync_debt(acc)?;

        let buyer_position = &mut ctx.accounts.buyer_position;
        if buyer_position.investor == Pubkey::default() {
            buyer_position.asset = asset_key;
            buyer_position.investor = buyer_key;
            buyer_position.bump = ctx.bumps.buyer_position;
        }
        buyer_position.accrue(acc)?;
        buyer_position.units = buyer_after;
        buyer_position.sync_debt(acc)?;

        let listing = &mut ctx.accounts.listing;
        listing.units = listing.units.checked_sub(units).ok_or(PierError::MathOverflow)?;
        listing.updated_at = Clock::get()?.unix_timestamp;

        emit!(Traded {
            asset: asset_key,
            seller: seller_key,
            buyer: buyer_key,
            units,
            price,
            amount,
        });
        Ok(())
    }

    // ---------------------------------------------------------------
    // Maturity
    // ---------------------------------------------------------------

    /// At maturity the issuer pays in the final amount (for example the
    /// residual value of the equipment), which is credited to all units like a
    /// last dividend. The asset is closed for new reports and trading.
    pub fn redeem_asset(ctx: Context<RedeemAsset>, final_amount: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let asset = &ctx.accounts.asset;
        require!(asset.status == asset_status::ISSUED, PierError::WrongAssetStatus);
        require!(now >= asset.maturity_at, PierError::NotMatured);
        let outstanding = asset
            .units_sold
            .checked_sub(asset.units_retired)
            .ok_or(PierError::MathOverflow)?;
        require!(outstanding > 0, PierError::NoUnitsOutstanding);
        if final_amount > 0 {
            token_interface::transfer_checked(
                CpiContext::new(
                    ctx.accounts.payout_token_program.key(),
                    token_interface::TransferChecked {
                        from: ctx.accounts.payer_payout.to_account_info(),
                        mint: ctx.accounts.payout_mint.to_account_info(),
                        to: ctx.accounts.payout_vault.to_account_info(),
                        authority: ctx.accounts.issuer.to_account_info(),
                    },
                ),
                final_amount,
                ctx.accounts.payout_mint.decimals,
            )?;
        }
        let asset = &mut ctx.accounts.asset;
        let increment = (final_amount as u128)
            .checked_mul(PRECISION)
            .ok_or(PierError::MathOverflow)?
            / outstanding as u128;
        asset.acc_per_unit = asset.acc_per_unit.checked_add(increment).ok_or(PierError::MathOverflow)?;
        asset.total_to_investors = asset
            .total_to_investors
            .checked_add(final_amount)
            .ok_or(PierError::MathOverflow)?;
        asset.status = asset_status::REDEEMED;
        asset.redeemed_at = now;
        asset.redemption_amount = final_amount;
        emit!(AssetRedeemed {
            asset: asset.key(),
            final_amount,
            units: outstanding,
        });
        Ok(())
    }

    /// After redemption, anyone may retire a holder's units: what they earned
    /// stays claimable, and the tokens are burned by the asset as permanent
    /// delegate.
    pub fn retire_units(ctx: Context<RetireUnits>) -> Result<()> {
        require!(
            ctx.accounts.asset.status == asset_status::REDEEMED,
            PierError::WrongAssetStatus
        );
        let units = ctx.accounts.position.units;
        require!(units > 0, PierError::NothingToRetire);
        let asset = &ctx.accounts.asset;
        let id_bytes = asset.id.to_le_bytes();
        let seeds: &[&[u8]] = &[SEED_ASSET, id_bytes.as_ref(), &[asset.bump]];
        let signer = &[seeds];
        let token_program_id = ctx.accounts.token_2022_program.key();
        token_interface::thaw_account(CpiContext::new_with_signer(
            token_program_id,
            token_interface::ThawAccount {
                account: ctx.accounts.holder_units.to_account_info(),
                mint: ctx.accounts.unit_mint.to_account_info(),
                authority: ctx.accounts.asset.to_account_info(),
            },
            signer,
        ))?;
        token_interface::burn(
            CpiContext::new_with_signer(
                token_program_id,
                token_interface::Burn {
                    mint: ctx.accounts.unit_mint.to_account_info(),
                    from: ctx.accounts.holder_units.to_account_info(),
                    authority: ctx.accounts.asset.to_account_info(),
                },
                signer,
            ),
            units,
        )?;
        token_interface::freeze_account(CpiContext::new_with_signer(
            token_program_id,
            token_interface::FreezeAccount {
                account: ctx.accounts.holder_units.to_account_info(),
                mint: ctx.accounts.unit_mint.to_account_info(),
                authority: ctx.accounts.asset.to_account_info(),
            },
            signer,
        ))?;

        let acc = ctx.accounts.asset.acc_per_unit;
        let position = &mut ctx.accounts.position;
        position.accrue(acc)?;
        position.units = 0;
        position.locked = 0;
        position.listed = 0;
        position.sync_debt(acc)?;
        let holder = position.investor;
        let asset = &mut ctx.accounts.asset;
        asset.units_retired = asset.units_retired.checked_add(units).ok_or(PierError::MathOverflow)?;
        emit!(UnitsRetired {
            asset: asset.key(),
            holder,
            units,
        });
        Ok(())
    }

    /// A holder collects everything credited to their units so far.
    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        let asset = &ctx.accounts.asset;
        let acc = asset.acc_per_unit;
        let position = &mut ctx.accounts.position;
        position.accrue(acc)?;
        position.sync_debt(acc)?;
        let amount = position.pending;
        require!(amount > 0, PierError::NothingToClaim);
        position.pending = 0;
        position.claimed = position
            .claimed
            .checked_add(amount)
            .ok_or(PierError::MathOverflow)?;

        let id_bytes = asset.id.to_le_bytes();
        let seeds: &[&[u8]] = &[SEED_ASSET, id_bytes.as_ref(), &[asset.bump]];
        token_interface::transfer_checked(
            CpiContext::new_with_signer(
                ctx.accounts.payout_token_program.key(),
                token_interface::TransferChecked {
                    from: ctx.accounts.payout_vault.to_account_info(),
                    mint: ctx.accounts.payout_mint.to_account_info(),
                    to: ctx.accounts.investor_payout.to_account_info(),
                    authority: ctx.accounts.asset.to_account_info(),
                },
                &[seeds],
            ),
            amount,
            ctx.accounts.payout_mint.decimals,
        )?;

        emit!(Claimed {
            asset: asset.key(),
            investor: ctx.accounts.investor.key(),
            amount,
        });
        Ok(())
    }
}

// -------------------------------------------------------------------
// Arguments
// -------------------------------------------------------------------

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct CreateAssetArgs {
    pub asset_type: u8,
    pub name: String,
    pub location: String,
    pub doc_hash: [u8; 32],
    pub doc_uri: String,
    pub docs: Vec<Document>,
    pub offering_start: i64,
    pub offering_end: i64,
    pub min_units: u64,
    pub unit_price: u64,
    pub total_units: u64,
    pub retail_cap_units: u64,
    pub verifiers: Vec<Pubkey>,
    pub quorum: u8,
    pub reporter: Pubkey,
    pub meter: Pubkey,
    pub maturity_at: i64,
    pub metric_unit: u8,
    pub tolerance_bps: u16,
    pub investor_share_bps: u16,
    pub splits: Vec<Split>,
    pub co2_factor: u64,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct SubmitReportArgs {
    pub period_start: i64,
    pub period_end: i64,
    pub metric: u64,
    pub revenue: u64,
    pub data_hash: [u8; 32],
    pub data_uri: String,
}

// -------------------------------------------------------------------
// Accounts
// -------------------------------------------------------------------

#[derive(Accounts)]
pub struct InitPlatform<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(
        init,
        payer = admin,
        space = 8 + Platform::INIT_SPACE,
        seeds = [SEED_PLATFORM],
        bump
    )]
    pub platform: Account<'info, Platform>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(wallet: Pubkey)]
pub struct SetIssuer<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [SEED_PLATFORM], bump = platform.bump, has_one = admin @ PierError::Unauthorized)]
    pub platform: Account<'info, Platform>,
    #[account(
        init_if_needed,
        payer = admin,
        space = 8 + IssuerRecord::INIT_SPACE,
        seeds = [SEED_ISSUER, wallet.as_ref()],
        bump
    )]
    pub issuer_record: Account<'info, IssuerRecord>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(wallet: Pubkey)]
pub struct SetInvestor<'info> {
    #[account(mut)]
    pub kyc_authority: Signer<'info>,
    #[account(seeds = [SEED_PLATFORM], bump = platform.bump, has_one = kyc_authority @ PierError::Unauthorized)]
    pub platform: Account<'info, Platform>,
    #[account(
        init_if_needed,
        payer = kyc_authority,
        space = 8 + InvestorRecord::INIT_SPACE,
        seeds = [SEED_INVESTOR, wallet.as_ref()],
        bump
    )]
    pub investor_record: Account<'info, InvestorRecord>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CreateAsset<'info> {
    #[account(mut)]
    pub issuer: Signer<'info>,
    #[account(mut, seeds = [SEED_PLATFORM], bump = platform.bump)]
    pub platform: Box<Account<'info, Platform>>,
    #[account(
        seeds = [SEED_ISSUER, issuer.key().as_ref()],
        bump = issuer_record.bump,
        constraint = issuer_record.approved @ PierError::IssuerNotApproved
    )]
    pub issuer_record: Box<Account<'info, IssuerRecord>>,
    #[account(
        init,
        payer = issuer,
        space = 8 + Asset::INIT_SPACE,
        seeds = [SEED_ASSET, platform.asset_count.to_le_bytes().as_ref()],
        bump
    )]
    pub asset: Box<Account<'info, Asset>>,
    /// CHECK: created in the handler as a Token-2022 mint with extensions.
    #[account(mut, seeds = [SEED_UNIT_MINT, asset.key().as_ref()], bump)]
    pub unit_mint: UncheckedAccount<'info>,
    pub payout_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        init,
        payer = issuer,
        seeds = [SEED_PAYOUT_VAULT, asset.key().as_ref()],
        bump,
        token::mint = payout_mint,
        token::authority = asset,
        token::token_program = payout_token_program
    )]
    pub payout_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        init,
        payer = issuer,
        seeds = [SEED_RAISE_VAULT, asset.key().as_ref()],
        bump,
        token::mint = payout_mint,
        token::authority = asset,
        token::token_program = payout_token_program
    )]
    pub raise_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_2022_program: Program<'info, Token2022>,
    pub payout_token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ApproveIssuance<'info> {
    pub registrar: Signer<'info>,
    #[account(seeds = [SEED_PLATFORM], bump = platform.bump, has_one = registrar @ PierError::Unauthorized)]
    pub platform: Box<Account<'info, Platform>>,
    #[account(mut, seeds = [SEED_ASSET, asset.id.to_le_bytes().as_ref()], bump = asset.bump)]
    pub asset: Box<Account<'info, Asset>>,
}

#[derive(Accounts)]
pub struct Subscribe<'info> {
    #[account(mut)]
    pub investor: Signer<'info>,
    #[account(seeds = [SEED_INVESTOR, investor.key().as_ref()], bump = investor_record.bump)]
    pub investor_record: Box<Account<'info, InvestorRecord>>,
    #[account(mut, seeds = [SEED_ASSET, asset.id.to_le_bytes().as_ref()], bump = asset.bump)]
    pub asset: Box<Account<'info, Asset>>,
    #[account(
        init_if_needed,
        payer = investor,
        space = 8 + Subscription::INIT_SPACE,
        seeds = [SEED_SUBSCRIPTION, asset.key().as_ref(), investor.key().as_ref()],
        bump
    )]
    pub subscription: Box<Account<'info, Subscription>>,
    #[account(address = asset.payout_mint)]
    pub payout_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        mut,
        token::mint = payout_mint,
        token::authority = investor,
        token::token_program = payout_token_program
    )]
    pub investor_payout: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut, address = asset.raise_vault)]
    pub raise_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    pub payout_token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct FinalizeOffering<'info> {
    pub caller: Signer<'info>,
    #[account(mut, seeds = [SEED_ASSET, asset.id.to_le_bytes().as_ref()], bump = asset.bump)]
    pub asset: Box<Account<'info, Asset>>,
}

#[derive(Accounts)]
pub struct SettleSubscription<'info> {
    #[account(mut)]
    pub caller: Signer<'info>,
    /// CHECK: the subscriber; checked against the subscription record.
    pub investor: UncheckedAccount<'info>,
    #[account(seeds = [SEED_INVESTOR, investor.key().as_ref()], bump = investor_record.bump)]
    pub investor_record: Box<Account<'info, InvestorRecord>>,
    #[account(mut, seeds = [SEED_ASSET, asset.id.to_le_bytes().as_ref()], bump = asset.bump)]
    pub asset: Box<Account<'info, Asset>>,
    #[account(
        mut,
        seeds = [SEED_SUBSCRIPTION, asset.key().as_ref(), investor.key().as_ref()],
        bump = subscription.bump,
        has_one = investor @ PierError::Unauthorized
    )]
    pub subscription: Box<Account<'info, Subscription>>,
    #[account(mut, address = asset.unit_mint)]
    pub unit_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        init_if_needed,
        payer = caller,
        associated_token::mint = unit_mint,
        associated_token::authority = investor,
        associated_token::token_program = token_2022_program
    )]
    pub investor_units: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        init_if_needed,
        payer = caller,
        space = 8 + Position::INIT_SPACE,
        seeds = [SEED_POSITION, asset.key().as_ref(), investor.key().as_ref()],
        bump
    )]
    pub position: Box<Account<'info, Position>>,
    #[account(address = asset.payout_mint)]
    pub payout_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        mut,
        token::mint = payout_mint,
        token::authority = investor,
        token::token_program = payout_token_program
    )]
    pub investor_payout: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut, address = asset.raise_vault)]
    pub raise_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_2022_program: Program<'info, Token2022>,
    pub payout_token_program: Interface<'info, TokenInterface>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AttestSupply<'info> {
    pub registrar: Signer<'info>,
    #[account(seeds = [SEED_PLATFORM], bump = platform.bump, has_one = registrar @ PierError::Unauthorized)]
    pub platform: Box<Account<'info, Platform>>,
    #[account(mut, seeds = [SEED_ASSET, asset.id.to_le_bytes().as_ref()], bump = asset.bump)]
    pub asset: Box<Account<'info, Asset>>,
    #[account(address = asset.unit_mint)]
    pub unit_mint: Box<InterfaceAccount<'info, Mint>>,
}

#[derive(Accounts)]
pub struct SetRestriction<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [SEED_PLATFORM], bump = platform.bump, has_one = admin @ PierError::Unauthorized)]
    pub platform: Box<Account<'info, Platform>>,
    #[account(seeds = [SEED_ASSET, asset.id.to_le_bytes().as_ref()], bump = asset.bump)]
    pub asset: Box<Account<'info, Asset>>,
    #[account(mut, has_one = asset)]
    pub position: Box<Account<'info, Position>>,
}

#[derive(Accounts)]
pub struct WithdrawRaise<'info> {
    pub issuer: Signer<'info>,
    #[account(
        mut,
        seeds = [SEED_ASSET, asset.id.to_le_bytes().as_ref()],
        bump = asset.bump,
        has_one = issuer @ PierError::Unauthorized
    )]
    pub asset: Box<Account<'info, Asset>>,
    #[account(address = asset.payout_mint)]
    pub payout_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(mut, address = asset.raise_vault)]
    pub raise_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        mut,
        token::mint = payout_mint,
        token::authority = issuer,
        token::token_program = payout_token_program
    )]
    pub issuer_payout: Box<InterfaceAccount<'info, TokenAccount>>,
    pub payout_token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct TransferUnits<'info> {
    #[account(mut)]
    pub from: Signer<'info>,
    /// CHECK: the receiving wallet; must have an approved investor record.
    pub to: UncheckedAccount<'info>,
    #[account(seeds = [SEED_INVESTOR, from.key().as_ref()], bump = from_record.bump)]
    pub from_record: Box<Account<'info, InvestorRecord>>,
    #[account(seeds = [SEED_INVESTOR, to.key().as_ref()], bump = to_record.bump)]
    pub to_record: Box<Account<'info, InvestorRecord>>,
    #[account(seeds = [SEED_ASSET, asset.id.to_le_bytes().as_ref()], bump = asset.bump)]
    pub asset: Box<Account<'info, Asset>>,
    #[account(address = asset.unit_mint)]
    pub unit_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        mut,
        associated_token::mint = unit_mint,
        associated_token::authority = from,
        associated_token::token_program = token_2022_program
    )]
    pub from_units: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        init_if_needed,
        payer = from,
        associated_token::mint = unit_mint,
        associated_token::authority = to,
        associated_token::token_program = token_2022_program
    )]
    pub to_units: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        mut,
        seeds = [SEED_POSITION, asset.key().as_ref(), from.key().as_ref()],
        bump = from_position.bump
    )]
    pub from_position: Box<Account<'info, Position>>,
    #[account(
        init_if_needed,
        payer = from,
        space = 8 + Position::INIT_SPACE,
        seeds = [SEED_POSITION, asset.key().as_ref(), to.key().as_ref()],
        bump
    )]
    pub to_position: Box<Account<'info, Position>>,
    pub token_2022_program: Program<'info, Token2022>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ForceTransfer<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [SEED_PLATFORM], bump = platform.bump, has_one = admin @ PierError::Unauthorized)]
    pub platform: Box<Account<'info, Platform>>,
    /// CHECK: the current holder; does not sign.
    pub from: UncheckedAccount<'info>,
    /// CHECK: the receiving wallet; must have an approved investor record.
    pub to: UncheckedAccount<'info>,
    #[account(seeds = [SEED_INVESTOR, to.key().as_ref()], bump = to_record.bump)]
    pub to_record: Box<Account<'info, InvestorRecord>>,
    #[account(seeds = [SEED_ASSET, asset.id.to_le_bytes().as_ref()], bump = asset.bump)]
    pub asset: Box<Account<'info, Asset>>,
    #[account(address = asset.unit_mint)]
    pub unit_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        mut,
        associated_token::mint = unit_mint,
        associated_token::authority = from,
        associated_token::token_program = token_2022_program
    )]
    pub from_units: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        init_if_needed,
        payer = admin,
        associated_token::mint = unit_mint,
        associated_token::authority = to,
        associated_token::token_program = token_2022_program
    )]
    pub to_units: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        mut,
        seeds = [SEED_POSITION, asset.key().as_ref(), from.key().as_ref()],
        bump = from_position.bump
    )]
    pub from_position: Box<Account<'info, Position>>,
    #[account(
        init_if_needed,
        payer = admin,
        space = 8 + Position::INIT_SPACE,
        seeds = [SEED_POSITION, asset.key().as_ref(), to.key().as_ref()],
        bump
    )]
    pub to_position: Box<Account<'info, Position>>,
    pub token_2022_program: Program<'info, Token2022>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SubmitReport<'info> {
    #[account(mut)]
    pub reporter: Signer<'info>,
    #[account(
        mut,
        seeds = [SEED_ASSET, asset.id.to_le_bytes().as_ref()],
        bump = asset.bump,
        has_one = reporter @ PierError::Unauthorized
    )]
    pub asset: Box<Account<'info, Asset>>,
    #[account(
        init,
        payer = reporter,
        space = 8 + Report::INIT_SPACE,
        seeds = [SEED_REPORT, asset.key().as_ref(), asset.report_count.to_le_bytes().as_ref()],
        bump
    )]
    pub report: Box<Account<'info, Report>>,
    /// CHECK: the instructions sysvar, read to find the meter's signature check.
    #[account(address = INSTRUCTIONS_SYSVAR_ID)]
    pub instructions: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct VerifyReport<'info> {
    pub verifier: Signer<'info>,
    #[account(
        mut,
        seeds = [SEED_ASSET, asset.id.to_le_bytes().as_ref()],
        bump = asset.bump
    )]
    pub asset: Box<Account<'info, Asset>>,
    #[account(
        mut,
        seeds = [SEED_REPORT, asset.key().as_ref(), report.index.to_le_bytes().as_ref()],
        bump = report.bump,
        has_one = asset
    )]
    pub report: Box<Account<'info, Report>>,
}

#[derive(Accounts)]
pub struct ListUnits<'info> {
    #[account(mut)]
    pub seller: Signer<'info>,
    #[account(seeds = [SEED_INVESTOR, seller.key().as_ref()], bump = seller_record.bump)]
    pub seller_record: Box<Account<'info, InvestorRecord>>,
    #[account(seeds = [SEED_ASSET, asset.id.to_le_bytes().as_ref()], bump = asset.bump)]
    pub asset: Box<Account<'info, Asset>>,
    #[account(
        mut,
        seeds = [SEED_POSITION, asset.key().as_ref(), seller.key().as_ref()],
        bump = position.bump
    )]
    pub position: Box<Account<'info, Position>>,
    #[account(
        init_if_needed,
        payer = seller,
        space = 8 + Listing::INIT_SPACE,
        seeds = [SEED_LISTING, asset.key().as_ref(), seller.key().as_ref()],
        bump
    )]
    pub listing: Box<Account<'info, Listing>>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CancelListing<'info> {
    #[account(mut)]
    pub seller: Signer<'info>,
    #[account(seeds = [SEED_ASSET, asset.id.to_le_bytes().as_ref()], bump = asset.bump)]
    pub asset: Box<Account<'info, Asset>>,
    #[account(
        mut,
        seeds = [SEED_POSITION, asset.key().as_ref(), seller.key().as_ref()],
        bump = position.bump
    )]
    pub position: Box<Account<'info, Position>>,
    #[account(
        mut,
        close = seller,
        seeds = [SEED_LISTING, asset.key().as_ref(), seller.key().as_ref()],
        bump = listing.bump
    )]
    pub listing: Box<Account<'info, Listing>>,
}

#[derive(Accounts)]
pub struct BuyListing<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,
    /// CHECK: the seller named in the listing; does not sign.
    pub seller: UncheckedAccount<'info>,
    #[account(seeds = [SEED_INVESTOR, buyer.key().as_ref()], bump = buyer_record.bump)]
    pub buyer_record: Box<Account<'info, InvestorRecord>>,
    #[account(seeds = [SEED_INVESTOR, seller.key().as_ref()], bump = seller_record.bump)]
    pub seller_record: Box<Account<'info, InvestorRecord>>,
    #[account(seeds = [SEED_ASSET, asset.id.to_le_bytes().as_ref()], bump = asset.bump)]
    pub asset: Box<Account<'info, Asset>>,
    #[account(
        mut,
        seeds = [SEED_LISTING, asset.key().as_ref(), seller.key().as_ref()],
        bump = listing.bump,
        has_one = seller @ PierError::Unauthorized
    )]
    pub listing: Box<Account<'info, Listing>>,
    #[account(address = asset.unit_mint)]
    pub unit_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        mut,
        associated_token::mint = unit_mint,
        associated_token::authority = seller,
        associated_token::token_program = token_2022_program
    )]
    pub seller_units: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        init_if_needed,
        payer = buyer,
        associated_token::mint = unit_mint,
        associated_token::authority = buyer,
        associated_token::token_program = token_2022_program
    )]
    pub buyer_units: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        mut,
        seeds = [SEED_POSITION, asset.key().as_ref(), seller.key().as_ref()],
        bump = seller_position.bump
    )]
    pub seller_position: Box<Account<'info, Position>>,
    #[account(
        init_if_needed,
        payer = buyer,
        space = 8 + Position::INIT_SPACE,
        seeds = [SEED_POSITION, asset.key().as_ref(), buyer.key().as_ref()],
        bump
    )]
    pub buyer_position: Box<Account<'info, Position>>,
    #[account(address = asset.payout_mint)]
    pub payout_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        mut,
        token::mint = payout_mint,
        token::authority = buyer,
        token::token_program = payout_token_program
    )]
    pub buyer_payout: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        mut,
        token::mint = payout_mint,
        token::authority = seller,
        token::token_program = payout_token_program
    )]
    pub seller_payout: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_2022_program: Program<'info, Token2022>,
    pub payout_token_program: Interface<'info, TokenInterface>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RedeemAsset<'info> {
    pub issuer: Signer<'info>,
    #[account(
        mut,
        seeds = [SEED_ASSET, asset.id.to_le_bytes().as_ref()],
        bump = asset.bump,
        has_one = issuer @ PierError::Unauthorized
    )]
    pub asset: Box<Account<'info, Asset>>,
    #[account(address = asset.payout_mint)]
    pub payout_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        mut,
        token::mint = payout_mint,
        token::authority = issuer,
        token::token_program = payout_token_program
    )]
    pub payer_payout: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut, address = asset.payout_vault)]
    pub payout_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    pub payout_token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct RetireUnits<'info> {
    pub caller: Signer<'info>,
    /// CHECK: the holder whose units are retired; checked through the position.
    pub holder: UncheckedAccount<'info>,
    #[account(mut, seeds = [SEED_ASSET, asset.id.to_le_bytes().as_ref()], bump = asset.bump)]
    pub asset: Box<Account<'info, Asset>>,
    #[account(mut, address = asset.unit_mint)]
    pub unit_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        mut,
        associated_token::mint = unit_mint,
        associated_token::authority = holder,
        associated_token::token_program = token_2022_program
    )]
    pub holder_units: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        mut,
        seeds = [SEED_POSITION, asset.key().as_ref(), holder.key().as_ref()],
        bump = position.bump
    )]
    pub position: Box<Account<'info, Position>>,
    pub token_2022_program: Program<'info, Token2022>,
}

#[derive(Accounts)]
pub struct InitReserve<'info> {
    #[account(mut)]
    pub issuer: Signer<'info>,
    #[account(
        seeds = [SEED_ASSET, asset.id.to_le_bytes().as_ref()],
        bump = asset.bump,
        has_one = issuer @ PierError::Unauthorized
    )]
    pub asset: Box<Account<'info, Asset>>,
    #[account(
        init,
        payer = issuer,
        space = 8 + Reserve::INIT_SPACE,
        seeds = [SEED_RESERVE, asset.key().as_ref()],
        bump
    )]
    pub reserve: Box<Account<'info, Reserve>>,
    #[account(address = asset.payout_mint)]
    pub payout_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        init,
        payer = issuer,
        seeds = [SEED_RESERVE_VAULT, asset.key().as_ref()],
        bump,
        token::mint = payout_mint,
        token::authority = asset,
        token::token_program = payout_token_program
    )]
    pub reserve_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    pub payout_token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(index: u64)]
pub struct SlashReserve<'info> {
    #[account(mut)]
    pub caller: Signer<'info>,
    #[account(mut, seeds = [SEED_ASSET, asset.id.to_le_bytes().as_ref()], bump = asset.bump)]
    pub asset: Box<Account<'info, Asset>>,
    #[account(
        seeds = [SEED_REPORT, asset.key().as_ref(), index.to_le_bytes().as_ref()],
        bump = report.bump,
        has_one = asset
    )]
    pub report: Box<Account<'info, Report>>,
    #[account(mut, seeds = [SEED_RESERVE, asset.key().as_ref()], bump = reserve.bump, has_one = asset)]
    pub reserve: Box<Account<'info, Reserve>>,
    #[account(mut, address = reserve.vault)]
    pub reserve_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut, address = asset.payout_vault)]
    pub payout_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(address = asset.payout_mint)]
    pub payout_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        init,
        payer = caller,
        space = 8 + SlashRecord::INIT_SPACE,
        seeds = [SEED_SLASH, asset.key().as_ref(), index.to_le_bytes().as_ref()],
        bump
    )]
    pub slash_record: Box<Account<'info, SlashRecord>>,
    pub payout_token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ReleaseReserve<'info> {
    pub issuer: Signer<'info>,
    #[account(
        seeds = [SEED_ASSET, asset.id.to_le_bytes().as_ref()],
        bump = asset.bump,
        has_one = issuer @ PierError::Unauthorized
    )]
    pub asset: Box<Account<'info, Asset>>,
    #[account(mut, seeds = [SEED_RESERVE, asset.key().as_ref()], bump = reserve.bump, has_one = asset)]
    pub reserve: Box<Account<'info, Reserve>>,
    #[account(mut, address = reserve.vault)]
    pub reserve_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(address = asset.payout_mint)]
    pub payout_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        mut,
        token::mint = payout_mint,
        token::authority = issuer,
        token::token_program = payout_token_program
    )]
    pub issuer_payout: Box<InterfaceAccount<'info, TokenAccount>>,
    pub payout_token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct SettleReport<'info> {
    pub issuer: Signer<'info>,
    #[account(
        mut,
        seeds = [SEED_ASSET, asset.id.to_le_bytes().as_ref()],
        bump = asset.bump,
        has_one = issuer @ PierError::Unauthorized
    )]
    pub asset: Box<Account<'info, Asset>>,
    #[account(
        mut,
        seeds = [SEED_REPORT, asset.key().as_ref(), report.index.to_le_bytes().as_ref()],
        bump = report.bump,
        has_one = asset
    )]
    pub report: Box<Account<'info, Report>>,
    #[account(address = asset.payout_mint)]
    pub payout_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        mut,
        token::mint = payout_mint,
        token::authority = issuer,
        token::token_program = payout_token_program
    )]
    pub payer_payout: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(mut, address = asset.payout_vault)]
    pub payout_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    pub payout_token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct Claim<'info> {
    pub investor: Signer<'info>,
    #[account(seeds = [SEED_ASSET, asset.id.to_le_bytes().as_ref()], bump = asset.bump)]
    pub asset: Box<Account<'info, Asset>>,
    #[account(
        mut,
        seeds = [SEED_POSITION, asset.key().as_ref(), investor.key().as_ref()],
        bump = position.bump
    )]
    pub position: Box<Account<'info, Position>>,
    #[account(address = asset.payout_mint)]
    pub payout_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(mut, address = asset.payout_vault)]
    pub payout_vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        mut,
        token::mint = payout_mint,
        token::authority = investor,
        token::token_program = payout_token_program
    )]
    pub investor_payout: Box<InterfaceAccount<'info, TokenAccount>>,
    pub payout_token_program: Interface<'info, TokenInterface>,
}

// -------------------------------------------------------------------
// Events
// -------------------------------------------------------------------

#[event]
pub struct IssuerSet {
    pub wallet: Pubkey,
    pub approved: bool,
}

#[event]
pub struct InvestorSet {
    pub wallet: Pubkey,
    pub status: u8,
    pub class: u8,
}

#[event]
pub struct AssetCreated {
    pub asset: Pubkey,
    pub id: u64,
    pub issuer: Pubkey,
    pub asset_type: u8,
    pub total_units: u64,
    pub unit_price: u64,
}

#[event]
pub struct IssuanceApproved {
    pub asset: Pubkey,
    pub total_units: u64,
    pub offering_start: i64,
    pub offering_end: i64,
}

#[event]
pub struct OfferingFinalized {
    pub asset: Pubkey,
    pub issued: bool,
    pub units_requested: u64,
    pub alloc_num: u64,
    pub alloc_den: u64,
}

#[event]
pub struct SubscriptionSettled {
    pub asset: Pubkey,
    pub investor: Pubkey,
    pub requested: u64,
    pub allocated: u64,
    pub refund: u64,
}

#[event]
pub struct SupplyAttested {
    pub asset: Pubkey,
    pub supply: u64,
    pub total_units: u64,
    pub at: i64,
}

#[event]
pub struct RestrictionSet {
    pub asset: Pubkey,
    pub investor: Pubkey,
    pub locked_units: u64,
    pub reason_hash: [u8; 32],
}

#[event]
pub struct ReserveInitialized {
    pub asset: Pubkey,
    pub bps: u16,
}

#[event]
pub struct ReserveWithheld {
    pub asset: Pubkey,
    pub index: u64,
    pub amount: u64,
    pub balance: u64,
}

#[event]
pub struct ReserveSlashed {
    pub asset: Pubkey,
    pub index: u64,
    pub amount: u64,
    pub balance: u64,
}

#[event]
pub struct ReserveReleased {
    pub asset: Pubkey,
    pub amount: u64,
}

#[event]
pub struct ReportAttested {
    pub asset: Pubkey,
    pub index: u64,
    pub verifier: Pubkey,
    pub reference: u64,
    pub count: u8,
    pub quorum: u8,
}

#[event]
pub struct Listed {
    pub asset: Pubkey,
    pub seller: Pubkey,
    pub units: u64,
    pub price: u64,
}

#[event]
pub struct ListingCancelled {
    pub asset: Pubkey,
    pub seller: Pubkey,
    pub units: u64,
}

#[event]
pub struct Traded {
    pub asset: Pubkey,
    pub seller: Pubkey,
    pub buyer: Pubkey,
    pub units: u64,
    pub price: u64,
    pub amount: u64,
}

#[event]
pub struct AssetRedeemed {
    pub asset: Pubkey,
    pub final_amount: u64,
    pub units: u64,
}

#[event]
pub struct UnitsRetired {
    pub asset: Pubkey,
    pub holder: Pubkey,
    pub units: u64,
}

#[event]
pub struct Subscribed {
    pub asset: Pubkey,
    pub investor: Pubkey,
    pub units: u64,
    pub cost: u64,
}

#[event]
pub struct UnitsTransferred {
    pub asset: Pubkey,
    pub from: Pubkey,
    pub to: Pubkey,
    pub units: u64,
    pub forced: bool,
}

#[event]
pub struct ForcedTransferReason {
    pub asset: Pubkey,
    pub reason_hash: [u8; 32],
}

#[event]
pub struct ReportSubmitted {
    pub asset: Pubkey,
    pub index: u64,
    pub metric: u64,
    pub revenue: u64,
}

#[event]
pub struct ReportVerified {
    pub asset: Pubkey,
    pub index: u64,
    pub reference: u64,
    pub deviation_bps: u32,
    pub status: u8,
}

#[event]
pub struct ReportResolved {
    pub asset: Pubkey,
    pub index: u64,
    pub approved: bool,
    pub metric: u64,
    pub revenue: u64,
}

#[event]
pub struct ReportSettled {
    pub asset: Pubkey,
    pub index: u64,
    pub revenue: u64,
    pub investor_amount: u64,
}

#[event]
pub struct Claimed {
    pub asset: Pubkey,
    pub investor: Pubkey,
    pub amount: u64,
}

// -------------------------------------------------------------------
// Errors
// -------------------------------------------------------------------

#[error_code]
pub enum PierError {
    #[msg("Not allowed for this signer")]
    Unauthorized,
    #[msg("Issuer is not approved")]
    IssuerNotApproved,
    #[msg("Investor is not approved to hold units")]
    InvestorNotApproved,
    #[msg("The offering is closed")]
    OfferingClosed,
    #[msg("Not enough units")]
    NotEnoughUnits,
    #[msg("Retail holding cap exceeded")]
    RetailCapExceeded,
    #[msg("Investor share and splits must add up to 10000 bps")]
    SplitsMustSumToWhole,
    #[msg("Split recipient accounts do not match the asset")]
    SplitAccountsMismatch,
    #[msg("Report is not in the right status for this action")]
    WrongReportStatus,
    #[msg("The reporting period has not ended yet")]
    PeriodNotOver,
    #[msg("The period overlaps one that was already reported")]
    PeriodOverlaps,
    #[msg("No units outstanding")]
    NoUnitsOutstanding,
    #[msg("Nothing to claim")]
    NothingToClaim,
    #[msg("String too long")]
    StringTooLong,
    #[msg("Invalid argument")]
    InvalidArgument,
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("Outside the subscription period")]
    NotInOfferingWindow,
    #[msg("The subscription period has not ended yet")]
    OfferingNotEnded,
    #[msg("The asset is not in the right stage for this action")]
    WrongAssetStatus,
    #[msg("This subscription was already settled")]
    AlreadySettled,
    #[msg("These units are under a disposal restriction")]
    UnitsLocked,
    #[msg("Token supply does not match the register")]
    SupplyMismatch,
    #[msg("No documents were filed")]
    MissingDocuments,
    #[msg("The report carries no signature from the asset's meter")]
    MeterSignatureMissing,
    #[msg("The meter signature does not match this report")]
    MeterSignatureMismatch,
    #[msg("This key is not one of the asset's verifiers")]
    NotAVerifier,
    #[msg("This verifier already attested the report")]
    AlreadyAttested,
    #[msg("Not enough verifiers signed")]
    QuorumNotMet,
    #[msg("These units are offered for sale")]
    UnitsListed,
    #[msg("The listing price is above the buyer's limit")]
    PriceTooHigh,
    #[msg("A holder cannot buy their own listing")]
    SelfTrade,
    #[msg("The asset has not reached maturity")]
    NotMatured,
    #[msg("No units to retire")]
    NothingToRetire,
    #[msg("The reserve accounts do not match the asset")]
    ReserveMismatch,
    #[msg("This report was not caught over-claiming")]
    NotSlashable,
    #[msg("Nothing to take from the reserve")]
    NothingToSlash,
}
