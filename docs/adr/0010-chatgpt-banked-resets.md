# ChatGPT and Claude banked resets are read-only

ChatGPT's `wham/usage` response carries the held count in
`rate_limit_reset_credits.available_count`. When that count is positive, the
Script asks the undocumented `wham/rate-limit-reset-credits` endpoint for
expiries, using the same Account and headers on both transports. Only available,
plan-supported entries supply expiries. If the optional lookup fails, the count
still shows and the usage reading keeps its own status. Users redeem resets at
ChatGPT. The plugin only makes GET requests for this feature.

The advice uses the Account's own readings. It says to use a reset when the
seven-day Window is at least 90% utilised with more than 24 hours until reset,
or when a credit expires within 24 hours and a reported Window has positive
Utilisation. Otherwise it says to hold. Expired credits drop out of the count,
and a stale reading keeps the count and next expiry without advice.

`applicable_available_count` is ignored: it read 0 beside a held, available
reset, and its meaning is undocumented.

Claude Code saves its own banked reset answer in `.claude.json` when the user
opens `/usage` interactively. The Script reads that answer without making a
request or borrowing Claude Code's client identity. A null or absent answer
means Claude Code skipped the question, so the Script remembers the last
answer for that login on disk. New or redeemed resets show up only after the
user opens `/usage` again in Claude Code on this machine.
