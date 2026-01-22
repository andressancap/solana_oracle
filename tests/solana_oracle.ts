import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { SolanaOracle } from "../target/types/solana_oracle";
import { PublicKey } from "@solana/web3.js";
import { assert } from "chai";

function stringToBytes32(input: string): Buffer {
  const buffer = Buffer.alloc(32);
  buffer.write(input);
  return buffer;
}

function bytes32ToString(input: number[]): string {
  return Buffer.from(input).toString("utf8").replace(/\u0000/g, "");
}

describe("solana_oracle", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.SolanaOracle as Program<SolanaOracle>;
  const authority = provider.wallet;

  let oraclePda: PublicKey;
  let oracleBump: number;

  before(async () => {
    [oraclePda, oracleBump] = PublicKey.findProgramAddressSync(
      [Buffer.from("oracle")],
      program.programId
    );
  });

  it("Initializes the oracle", async () => {
    const tx = await program.methods
      .initializeOracle()
      .accounts({
        oracle: oraclePda,
        authority: authority.publicKey,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .rpc();

    console.log("Oracle initialized:", tx);

    const oracleAccount = await program.account.priceOracle.fetch(oraclePda);
    assert.equal(
      oracleAccount.authority.toString(),
      authority.publicKey.toString()
    );
    assert.equal(oracleAccount.feedCount.toNumber(), 0);
    assert.equal(oracleAccount.bump, oracleBump);
  });

  it("Creates a price feed for SOL/USD", async () => {
    const symbol = "SOL/USD";
    const decimals = 8;
    const symbolBytes = stringToBytes32(symbol);

    const [feedPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("feed"), oraclePda.toBuffer(), symbolBytes],
      program.programId
    );

    const tx = await program.methods
      .createPriceFeed(Array.from(symbolBytes), decimals)
      .accounts({
        oracle: oraclePda,
        priceFeed: feedPda,
        authority: authority.publicKey,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .rpc();

    console.log("SOL/USD feed created:", tx);

    const feedAccount = await program.account.priceFeed.fetch(feedPda);
    assert.equal(bytes32ToString(feedAccount.symbol), symbol);
    assert.equal(feedAccount.decimals, decimals);
    assert.equal(feedAccount.price.toNumber(), 0);
    assert.equal(feedAccount.oracle.toString(), oraclePda.toString());

    const oracleAccount = await program.account.priceOracle.fetch(oraclePda);
    assert.equal(oracleAccount.feedCount.toNumber(), 1);
  });

  it("Updates the price for SOL/USD", async () => {
    const symbol = "SOL/USD";
    const newPrice = new anchor.BN(15000000000); // $150.00 with 8 decimals
    const symbolBytes = stringToBytes32(symbol);

    const [feedPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("feed"), oraclePda.toBuffer(), symbolBytes],
      program.programId
    );

    const tx = await program.methods
      .updatePrice(newPrice)
      .accounts({
        oracle: oraclePda,
        priceFeed: feedPda,
        authority: authority.publicKey,
      })
      .rpc();

    console.log("Price updated:", tx);

    const feedAccount = await program.account.priceFeed.fetch(feedPda);
    assert.equal(feedAccount.price.toString(), newPrice.toString());
    assert.isTrue(feedAccount.lastUpdated.toNumber() > 0);
  });



  it("Creates and updates multiple price feeds", async () => {
    const feeds = [
      { symbol: "BTC/USD", decimals: 8, price: new anchor.BN(4500000000000) }, // $45,000
      { symbol: "ETH/USD", decimals: 8, price: new anchor.BN(250000000000) }, // $2,500
    ];

    for (const feed of feeds) {
      const symbolBytes = stringToBytes32(feed.symbol);
      const [feedPda] = PublicKey.findProgramAddressSync(
        [Buffer.from("feed"), oraclePda.toBuffer(), symbolBytes],
        program.programId
      );

      // Create feed
      await program.methods
        .createPriceFeed(Array.from(symbolBytes), feed.decimals)
        .accounts({
          oracle: oraclePda,
          priceFeed: feedPda,
          authority: authority.publicKey,
          systemProgram: anchor.web3.SystemProgram.programId,
        })
        .rpc();

      // Update price
      await program.methods
        .updatePrice(feed.price)
        .accounts({
          oracle: oraclePda,
          priceFeed: feedPda,
          authority: authority.publicKey,
        })
        .rpc();

      // Verify
      const feedAccount = await program.account.priceFeed.fetch(feedPda);
      assert.equal(bytes32ToString(feedAccount.symbol), feed.symbol);
      assert.equal(feedAccount.price.toString(), feed.price.toString());

      console.log(`${feed.symbol} created and updated successfully`);
    }

    const oracleAccount = await program.account.priceOracle.fetch(oraclePda);
    assert.equal(oracleAccount.feedCount.toNumber(), 3); // SOL/USD + BTC/USD + ETH/USD
  });

  it("Verifies timestamps are updated correctly", async () => {
    const symbol = "SOL/USD";
    const symbolBytes = stringToBytes32(symbol);
    const [feedPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("feed"), oraclePda.toBuffer(), symbolBytes],
      program.programId
    );

    const beforeUpdate = await program.account.priceFeed.fetch(feedPda);
    const oldTimestamp = beforeUpdate.lastUpdated.toNumber();

    // Wait a moment
    await new Promise((resolve) => setTimeout(resolve, 1000));

    // Update price again
    const newPrice = new anchor.BN(16000000000); // $160.00
    await program.methods
      .updatePrice(newPrice)
      .accounts({
        oracle: oraclePda,
        priceFeed: feedPda,
        authority: authority.publicKey,
      })
      .rpc();

    const afterUpdate = await program.account.priceFeed.fetch(feedPda);
    const newTimestamp = afterUpdate.lastUpdated.toNumber();

    assert.isTrue(newTimestamp > oldTimestamp);
    console.log("Timestamp updated correctly:", oldTimestamp, "->", newTimestamp);
  });
});
