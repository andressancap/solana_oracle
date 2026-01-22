use anchor_lang::prelude::*;

declare_id!("ADRvWHwzzhsvDcwz2RkGkD7pAERRfCdPgxfhWPtmz5mh");

#[program]
pub mod solana_oracle {
    use super::*;

    pub fn initialize_oracle(ctx: Context<InitializeOracle>) -> Result<()> {
        let oracle = &mut ctx.accounts.oracle;
        oracle.authority = ctx.accounts.authority.key();
        oracle.feed_count = 0;
        oracle.bump = ctx.bumps.oracle;
        msg!("Oracle initialized with authority: {}", oracle.authority);
        Ok(())
    }

    pub fn create_price_feed(
        ctx: Context<CreatePriceFeed>,
        symbol: [u8; 32],
        decimals: u8,
    ) -> Result<()> {
        let feed = &mut ctx.accounts.price_feed;
        feed.oracle = ctx.accounts.oracle.key();
        feed.symbol = symbol;
        feed.price = 0;
        feed.last_updated = 0;
        feed.decimals = decimals;
        feed.bump = ctx.bumps.price_feed;

        let oracle = &mut ctx.accounts.oracle;
        oracle.feed_count += 1;

        Ok(())
    }

    pub fn update_price(ctx: Context<UpdatePrice>, price: u64) -> Result<()> {
        let feed = &mut ctx.accounts.price_feed;
        feed.price = price;
        feed.last_updated = Clock::get()?.unix_timestamp;
        
        Ok(())
    }
}

#[derive(Accounts)]
pub struct InitializeOracle<'info> {
    #[account(
        init,
        payer = authority,
        space = 8 + PriceOracle::INIT_SPACE,
        seeds = [b"oracle"],
        bump
    )]
    pub oracle: Account<'info, PriceOracle>,
    #[account(mut)]
    pub authority: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(symbol: [u8; 32])]
pub struct CreatePriceFeed<'info> {
    #[account(
        mut,
        seeds = [b"oracle"],
        bump = oracle.bump,
        has_one = authority
    )]
    pub oracle: Account<'info, PriceOracle>,
    #[account(
        init,
        payer = authority,
        space = 8 + PriceFeed::INIT_SPACE,
        seeds = [b"feed", oracle.key().as_ref(), symbol.as_ref()],
        bump
    )]
    pub price_feed: Account<'info, PriceFeed>,
    #[account(mut)]
    pub authority: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UpdatePrice<'info> {
    #[account(
        seeds = [b"oracle"],
        bump = oracle.bump,
        has_one = authority
    )]
    pub oracle: Account<'info, PriceOracle>,
    #[account(
        mut,
        seeds = [b"feed", oracle.key().as_ref(), price_feed.symbol.as_ref()],
        bump = price_feed.bump
    )]
    pub price_feed: Account<'info, PriceFeed>,
    pub authority: Signer<'info>,
}



#[account]
#[derive(InitSpace)]
pub struct PriceOracle {
    pub authority: Pubkey,
    pub feed_count: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct PriceFeed {
    pub oracle: Pubkey,
    pub symbol: [u8; 32],
    pub price: u64,
    pub last_updated: i64,
    pub decimals: u8,
    pub bump: u8,
}


