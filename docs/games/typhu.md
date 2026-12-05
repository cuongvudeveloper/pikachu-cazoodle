# Cờ tỷ phú

**Last updated:** 2026-12-05
**Source of truth:** `src/shared/games/typhu/` (engine, board, cards, types, settings, metadata), `src/worker/games/typhu.ts` (server hooks and persistence), `src/web/games/typhu/` (client).
**Authority:** server-authoritative. Clients send intents; the server applies the engine and stores the result.

Platform rules (lifecycle, recording, Elo) are in [gameplay](../gameplay.md). Cờ tỷ phú is always ranked.

The rules are the property-trading board game genre's standard rules. The owner chose the scope on 2026-12-05: auctions, trading between players, the Free Parking pot as an optional house rule, and net worth as the tiebreak when the room clock ends the game. The board's names (Vietnamese places), colours, price and rent table and card wording are this project's own, not copied from any branded edition.

## Board

- 40 squares in the classic layout: Xuất phát (0), Nhà tù (10), Bãi đỗ xe (20), Vào tù (30) on the corners.
- 22 lots in 8 colour groups (2 or 3 lots each), 4 railway stations (Ga Hà Nội, Ga Vinh, Ga Đà Nẵng, Ga Sài Gòn), 2 utilities (Công ty Điện lực, Công ty Cấp nước), 2 taxes (Thuế thu nhập $200, Thuế tiêu thụ đặc biệt $100), 3 Cơ hội and 3 Khí vận squares.
- Every lot has a price, a house cost and six rents (bare, 1-4 houses, hotel), in `board.ts`. Mortgage value is half the price; paying it off costs that plus 10%.

## Turns

- 2 to 6 players, $1500 each, all on Xuất phát. The first player is random, then play follows join order and skips bankrupt players.
- **Roll.** Two fair dice from the server's secure random source. Passing or landing on Xuất phát pays $200 (also when a card moves the player forward past it).
- **Doubles** roll again after the square is resolved. The third double in a row sends the player to jail instead of moving.
- **Unowned property.** The player may buy at the printed price. Declining starts an auction (`auctions`, on by default). With auctions off, the property stays with the bank.
- **Rent** is collected automatically. Lots: the rent for the building level; a bare lot of a full colour group pays double. Stations: $25, $50, $100, $200 by how many stations the owner holds. Utilities: 4x the dice total, 10x when the owner holds both. Mortgaged property pays no rent. An owner in jail still collects.
- **Taxes** are paid to the bank. **Cards** are drawn at random from what is left of the pile (a pile refills when empty, minus any held jail card).
- **Done.** After the square is resolved the player may build, mortgage, trade, then ends the turn (or rolls again after a double).

## Cards

16 Cơ hội and 16 Khí vận cards (`cards.ts`). The kinds follow the genre's standard decks: advance to a square (with the salary when passing Xuất phát), advance to the nearest station (pay double rent) or utility (pay 10x a new roll), go back 3, go to jail, a "ra tù miễn phí" card kept until used or traded, receive or pay the bank, pay per house and hotel, collect from or pay every other player.

## Jail

- Sent to jail by the Vào tù square, a card or three doubles; no salary.
- On their turn a jailed player may pay $50 or use a jail card and then roll normally, or roll for doubles. Doubles free them and they move by that roll, without another roll. After the third failed try they pay $50 and move by that roll.

## Building

- Only on a full colour group with no lot mortgaged, evenly (a lot may not get a building while another lot of its group has fewer), at the lot's house cost.
- Four houses then a hotel. The hotel returns the 4 houses to the bank.
- The bank holds 32 houses and 12 hotels. When none is left, nobody can build that step.
- Selling is also even and pays half the cost. Selling a hotel brings back 4 houses; if the bank has fewer than 4, the lot keeps what the bank has and the rest is paid out at half price.
- A lot can be mortgaged only when its group has no buildings.

## Trades

- The player whose turn it is (before rolling or after resolving their square) offers cash, properties and jail cards to one other player and asks for theirs.
- The other player accepts, rejects or counters with their own terms (`counter`), which swaps the roles: the original proposer now accepts, rejects or counters again, so the two can haggle back and forth. Whoever made the latest offer may withdraw it. A property in a group with buildings cannot be traded.
- The receiver of a mortgaged property pays the 10% interest at once.

## Debt and bankruptcy

- A payment the player cannot cover becomes a debt. Debts are settled in order. The debtor may sell buildings and mortgage, then pay, or declare bankruptcy.
- **Bankrupt to a player.** Buildings are sold to the bank at half price. Then all cash, property (mortgaged property stays mortgaged, and the new owner pays the 10% interest) and jail cards go to the creditor.
- **Bankrupt to the bank.** Property returns to the bank unmortgaged and without buildings, and is auctioned one by one (with auctions on). Jail cards return to their piles.
- The game ends when one player is left. That player wins.

## Settings

| Key | Label | Values | Default |
|---|---|---|---|
| `auctions` | Đấu giá đất | boolean | true |
| `freeParking` | Hũ tiền Bãi đỗ xe | boolean | false |
| `turnSeconds` | Giới hạn thời gian mỗi lượt (giây) | 20-180 (5) | 60 |
| `scene` | Phông nền | the Ludo backdrops (see [games/ludo](ludo.md#settings)) | `room` |

- `auctions` is the official rule; switching it off is a house rule.
- `freeParking` is a house rule, not official: taxes, card payments to the bank and jail fines go into a pot; landing on Bãi đỗ xe collects it. Purchases, building, mortgage payoffs and interest never go to the pot.
- `turnSeconds` is a time limit, not a rule. `scene` is cosmetic.

## Timeouts and leaving

- Every action renews the deadline of `turnSeconds`. On timeout the server acts for whoever must act: roll; buy when affordable, else decline; pass in an auction; in debt, sell and mortgage until the debt is covered, then pay, else go bankrupt; reject a trade (ending any haggling); end the turn.
- The third consecutive timeout of a player makes them bankrupt to the bank. The count resets on any accepted action of theirs.
- Forfeit or a deleted account makes the player bankrupt to the bank. A pending trade involving them is cancelled and they leave any auction.

## Ranking and results

- The winner (last player left) is first. When the room clock ends the game, players still in are ranked by **net worth**: cash, plus the price of each property (mortgaged at half), plus buildings at cost. This is the genre's official short-game rule. Equal net worth shares a placement.
- Bankrupt players follow, the last to go bankrupt first.
- Result details: `{ worth, cash }`; the match score is net worth. The leaderboard metric is rating.

## Characters and backdrops

Tokens reuse the Ludo characters (`memberChoice` options are `LUDO_CHARACTERS`, unique per room) and the room's `scene` reuses the Ludo backdrops, with the Ludo previews in the waiting room.

## Client presentation

Source: `src/web/games/typhu/`. None of this affects the rules.

- **Views.** A full-screen match. The Ludo 2D/3D switch picks a 2D grid board (`Board2D.tsx`) or a 3D table (`Board3D.tsx`). The 3D table is dressed like the Ludo table: the board texture sits in the same wooden frame with a brass inlay on the room's backdrop, with the Ludo sky, lights and dust, and each player's 3D character figure as the token. Houses and hotels are meshes that drop in when built; the Cơ hội and Khí vận piles lie on the centre, and a drawn card lifts off its pile, flips and lands face up. The 2D grid sits in a matching wooden frame. Both boards share one look: every square has a picture (a landmark emoji per place, `squareIcon` in `model.ts`) above its name, which carries a light halo so it stays readable; lots have a glossy colour band, prices sit in a small pill, Cơ hội, Khí vận, tax, station and utility squares are tinted, the four corners have their own artwork, an owned square gets the owner's frame and, in place of the price, a pill in the owner's colour with its current rent (`rentTag` in `model.ts`; ×4 or ×10 the dice for a utility), and the centre felt shows the title and dashed spots for the two card piles. Text on the 2D board is sized in container units of the board, so it grows with the board rather than the window; long names get a smaller size and up to three lines (the 3D texture shrinks each name until it fits between picture and price), so no name is cut off. Tokens are large discs drawn in their own layer just off the inner edge of their square (off the inner corner for corners), so they never cover a name or price. Each player gets a clearly distinct colour: the character's colour unless it is close to an earlier player's, then a strong fallback (`distinctColors` in `model.ts`). The 3D camera looks down steeply so the far row stays readable. A WebGL failure falls back to the 2D board.
- **Animation** (`playback.ts`, `motion.ts`, `Fx.tsx`). As in Ludo, accepted states play one at a time: a roll that moved a token is split so the dice are thrown first (the shared `ludo/three/Dice3D.tsx` die thrown onto the board from the roller's side in 3D, the tumbling CSS dice in the 2D centre), then the token hops square by square along the log's `move` events (backwards only for the "Lùi lại 3 ô" card, long card moves compressed) and flies to jail. Buttons stay disabled until the board settles. On top: the turn banner, a callout for notable events (rent, purchase, jail, tax, salary, doubles, bankruptcy), cash changes floating beside each player, the Ludo sound cues with the mute toggle, and confetti with banknotes for the winner. Reduced motion skips all of it.
- **HUD** (`Panel.tsx`). The action box for the current phase (roll, jail options, buy, auction bids, debt, trade answer with accept, counter-offer or reject, end turn) with the deadline countdown. The selected square's card shows price, rents, the current rent (or what the owner collects), who owns each square of the same set (colour group, stations or utilities) and the build, sell, mortgage and pay-off buttons. The buy prompt shows the cash left after buying and the set's owners. Before a roll the player sees the chance of ending on another player's rent square 2-12 steps ahead and the costliest one in reach (a hint: doubles and cards are ignored). A player list shows cash, net worth, the square each player is on and a chip per owned property (group colour; ★ full group, a digit for houses, K for a hotel, faded when mortgaged) that selects the square.
- **Dialogs** (`Dialogs.tsx`). Trade offer, results, event log and rules.

## Authority and anti-cheat

- The state lives in `rooms.game_state_json` and has no hidden information: cards are drawn at draw time, so no deck order is stored. The stored version is an optimistic lock.
- Dice, card draws and the utility re-roll come from the server's secure random source.
- **Actions** (exact keys only): `roll`, `payJail`, `useJailCard`, `buy`, `decline`, `pass`, `pay`, `bankrupt`, `accept`, `reject`, `cancel`, `end`; `{type, square}` for `build`, `sell`, `mortgage`, `unmortgage`; `{type:"bid", amount}`; `{type:"offer", to, give, take}` with sides `{cash, squares, jailCards}`. The server checks who must act and in which phase. It recomputes every amount, ownership and building rule.
- Errors: `not_your_turn` (not the expected actor), `wrong_phase`, `illegal_move` (rule broken or not affordable), `invalid_action` (malformed).
- Same version-race retry and rate limit as Ludo. See [games/ludo](ludo.md#authority-and-anti-cheat).

### Known limits

- Timeouts are applied when the room is read, so a room with no readers does not move.
- Only the player whose turn it is builds or proposes trades; the official rules let any player do so between turns.
