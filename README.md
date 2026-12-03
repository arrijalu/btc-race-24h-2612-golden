[![make.fun · btc-race-24h-20261202-1800](https://make.fun/badge/btc-race-24h-20261202-1800.svg)](https://make.fun/bounty/btc-race-24h-20261202-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261202-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261202-1800/arrijalu/btc-race-24h-2612-golden/rank.svg)](https://make.fun/bounty/btc-race-24h-20261202-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261202-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261202-1800/arrijalu/btc-race-24h-2612-golden/reward.svg)](https://make.fun/bounty/btc-race-24h-20261202-1800/reward?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261202-1800)

# BTC Trading Bot — make.fun btc-race-24h-20261202-1800

An entry for the make.fun `btc-race-24h-20261202-1800` competition ("Race a BTC trading bot live for 24 hours").

## What the Bot Does
- **Ladder Entry**: Deploys the initial 1,000 USDC capital over the first 4 bars (3 clips of 100 USDC per bar) and re-enters after brake exits using up to 10 clips per bar.
- **4-Hour Z-Score Band Brake**: Computes the z-score of the current close against a 4-hour window (240 bars). When stretched above the mean ($z > +1.0$), it steps aside to cash; when stretched below ($z < -1.0$), it re-enters long (subject to a 60-bar flip cooldown).
- **Position Trim**: Trims the position when weight exceeds maximum limits by selling 100 USDC clips.

## Cost Arithmetic
A fill costs 4 bps protocol fee + 2 bps modelled slippage + ~4 bps pool swap fee + ~1.6 bps price impact per 100 USDC clip, resulting in a round-trip cost of ~26 bps. The bot avoids high-frequency churn to preserve edge against transaction costs.

## Guardrails Targeted
- At least 1 filled trade.
- Maximum drawdown $\le$ 25%.

## Local Grading
Run the local grader to verify performance and reproduce results:
```bash
export PATH=/home/hermes/.hermes/tools/node-26.12.1-linux-x64/bin:$PATH
node /home/hermes/mf-2612-006/kits/btc-race-24h-20261202-1800-kit/btc-race-24h-20261202-1800-kit/cli/makefun.mjs grade-local --kit /home/hermes/mf-2612-006/kits/btc-race-24h-20261202-1800-kit/btc-race-24h-20261202-1800-kit --bot /home/hermes/mf-2612-006/build-golden/repo --driver process --worktree
```
