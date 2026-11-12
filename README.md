# StoQr 📦

> Your intelligent inventory assistant — track what you have, get alerted when you're running low, and find the best prices near you.

## The Problem

Most people manage their home inventory with paper lists, mental notes, or not at all. They run out of milk mid-week, forget to buy washing powder, or overspend because they don't know which store is cheapest.

StoQr fixes that.

## Features

- **Inventory tracking** — add and manage household items with quantities and units
- **Smart alerts** — get notified when stock hits your low threshold
- **Quick updates** — tap − or + to update quantities instantly
- **Shopping list** — low stock items appear automatically, add extras manually
- **Price comparison** — see which local store has the cheapest prices, powered by community data
- **Receipt-aware** — manual items on your shopping list can be converted to inventory in one tap

## PayPal AI Hackathon: Split the shop

**One person pays at the till, then spends a week chasing housemates for their share. stoQr does the chasing.**

The agent proposes, you approve. stoQr never moves money without your tap, and housemates don't need the app: they get a normal PayPal invoice by email.

### How it works

1. **Scan the receipt.** Claude reads the photo, lists items, packs and prices, and matches them to your cupboard. The photo is never stored.
2. **AI guesses whose items are whose.** It learns from your past splits ("Sam always buys the oat milk"). Tap any item to change who it's for.
3. **Request with PayPal.** One tap sends each housemate a PayPal invoice for their share (shared items split evenly, plus their own items).
4. **Auto-chase.** Every day stoQr checks PayPal, reminds anyone who hasn't paid after 3 days, and sends you a push notification when someone pays you back.

### Built during the hackathon (8 to 12 Nov 2026)

stoQr (cupboard tracking, low stock alerts, shopping list) existed before. Everything below is new:

- Housemates, receipt scanning, split, requests sent and split history screens (`app/housemates.tsx`, `app/scan-receipt.tsx`, `app/split.tsx`, `app/split-sent.tsx`, `app/splits.tsx`)
- `supabase/functions/read-receipt`: Claude vision reads the receipt and matches items to the cupboard
- `supabase/functions/split`: Claude suggests owners; PayPal Invoicing v2 creates, sends, reminds and marks as paid; a daily cron chase with Expo push notifications
- Database tables for housemates, splits, split lines, requests and push tokens (`supabase/migrations/20261108120000_split_the_shop.sql`)
- Confirm restock now hands off to the split; the shopping list has a "Scan a receipt" button

### Try it

- **Android APK:** APK_LINK
- **stoQr test login:** `JUDGE_EMAIL` / password in the Devpost testing instructions. This account already has housemates set up with PayPal sandbox emails.
- **Pay as a housemate:** open the invoice email link and sign in with the PayPal sandbox buyer account in the Devpost testing instructions. Then reopen the split in stoQr: it shows Paid.

Everything uses the **PayPal sandbox**, so no real money moves.

### Run it yourself

1. Follow Getting Started below.
2. Run the migrations, then deploy the `split` and `read-receipt` edge functions.
3. Add the function secrets: `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_API_BASE` (`https://api-m.sandbox.paypal.com`), `ANTHROPIC_API_KEY`, `CRON_SECRET`.
4. Turn on `pg_cron` and `pg_net`, then schedule a daily POST to the `split` function with body `{"action":"chase"}` and header `x-cron-secret`.
5. Build a development client (`eas build --profile development`). Receipt scanning and push notifications don't run in Expo Go.

### In production

Each user would connect their own PayPal account (PayPal Commerce Platform / Log in with PayPal) so invoices come from them. For the hackathon, invoices come from one sandbox business account.

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React Native + Expo (iOS, Android, Web) |
| Navigation | Expo Router (file-based) |
| Backend | Supabase (PostgreSQL + Auth) |
| Language | TypeScript |
| State | React Context + Custom Hooks |
| Notifications | Expo Notifications (local) |

## Architecture Highlights

- **Multi-tenancy from day one** — data model supports individual users and future business accounts
- **Row Level Security** — database-level security policies ensure users only ever access their own data
- **Optimistic UI updates** — quantity changes feel instant; database syncs in the background
- **Crowdsourced pricing** — price comparison aggregates data from all users, improving over time

## Getting Started

### Prerequisites
- Node.js 18+
- Expo CLI
- Supabase account

### Installation

```bash
git clone https://github.com/didymus707/stoqr.git
cd stoqr
npm install
```

### Environment Setup

Create a `.env` file in the root:
EXPO_PUBLIC_SUPABASE_URL=your_supabase_url
EXPO_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key

### Database Setup

Run the SQL migrations in `/supabase/migrations` against your Supabase project.

### Run

```bash
npx expo start
```

Press `w` for web, scan QR for iOS/Android via Expo Go.

## Project Structure

stoqr/
├── app/                  # Screens (Expo Router file-based routing)
│   ├── (tabs)/           # Tab navigator screens
│   ├── add-item.tsx      # Add inventory item
│   ├── edit-item.tsx     # Edit inventory item
│   ├── sign-in.tsx       # Authentication
│   ├── sign-up.tsx       # Authentication
│   └── profile.tsx       # User profile
├── components/           # Reusable UI components
├── constants/            # Theme (colours, spacing, typography)
├── hooks/                # Custom React hooks
│   ├── useInventory.ts   # Inventory data + operations
│   └── useShoppingList.ts # Shopping list logic
├── lib/                  # Third party setup
│   ├── supabase.ts       # Supabase client
│   └── notifications.ts  # Push notification helpers
├── stores/               # Global state
│   └── auth.tsx          # Auth context + session management
└── types/                # TypeScript interfaces
└── database.ts       # Database type definitions

## Roadmap

- [x] Receipt scanning (AI)
- [ ] Consumption rate prediction
- [ ] Multiple inventories per user
- [ ] Business tier (multi-location, team roles)
- [ ] Android push notifications (development build)
- [ ] Siri / Google Assistant integration

## Contributing

This project is in active development. Issues and PRs welcome.

## License

MIT