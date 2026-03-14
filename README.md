# Burst - Memecoin Trading App

A sleek memecoin trading app built with Expo and React Native.

## Features

- **Sign In**: Dark-themed sign-in with X, Apple, Google, email, and wallet authentication
- **Onboarding**: New users get a real Solana wallet generated automatically
- **Wallet Backup**: Seed phrase backup screen during onboarding
- **Biometrics**: Optional Face ID/Touch ID protection for wallet security
- **Home**: Browse memecoin tokens with mini price charts, market cap, and age
- **Search**: Find tokens with trending searches and screener filters
- **Leaderboard**: Top 100 traders with time filters (24h, 7d, 30d, All) and animated weekly top trades carousel
- **Create**: Launch new coins with image, name, ticker, and description
- **Wallet**: View balance, deposit/receive/send, creator rewards, token holdings
- **Profile/Settings**: Account settings, wallets, authentication, favorites, logout
- **Real Swaps**: Buy and sell tokens using Jupiter Ultra API
- **Token Holdings**: View your purchased tokens in the wallet Coins section
- **Favorites**: Star coins to save them for quick access from settings
- **Trader Profiles**: Click any trader to view their profile with stats, P&L, win rate, and recent trades

## Screens

1. `/sign-in` - Authentication screen (with secret skip button)
2. `/onboarding-wallet` - Wallet generation and seed phrase backup
3. `/onboarding-biometrics` - Face ID/Touch ID setup
4. `/(tabs)/index` - Home screen with token list and mini charts
5. `/(tabs)/search` - Search with trending tokens and screeners, leaderboard with top 100 traders
6. `/(tabs)/create` - New coin creation form
7. `/(tabs)/wallet` - Wallet with balance, actions, and token holdings
8. `/(tabs)/profile` - Settings menu
9. `/token/[id]` - Token detail page with price chart and PNL position
10. `/buy` - Buy/sell screen with swipe-to-confirm
11. `/swap-success` - Clean success screen after successful swap
12. `/holder/[id]` - Holder profile page with portfolio chart, stats, and open positions
13. `/trader/[id]` - Trader profile page with dynamically generated stats, recent trades, and random followers/following

## Authentication & Onboarding

- **Clerk Integration**: All authentication flows powered by Clerk via the Frontend API (FAPI)
- **OAuth Providers**: Google, X (Twitter), Apple — all via Clerk's managed OAuth
- **Email/Password**: Email auth through Clerk FAPI (sign-in and sign-up)
- **Wallet Authentication**: Quick anonymous wallet accounts for crypto-native users
- **Backend-Driven OAuth**: OAuth flows go through the backend (`/api/auth/clerk/oauth/:provider/start`) which communicates with Clerk's FAPI, avoiding SDK compatibility issues with Metro bundler
- **Wallet Generation**: Real Solana wallets using BIP39 mnemonic
- **Biometric Security**: expo-local-authentication for Face ID/Touch ID

## Trading

- **Jupiter Ultra API**: Real token swaps on Solana mainnet
- **Wallet Holdings**: Fetched via Solana RPC `getTokenAccountsByOwner`
- **Token Metadata**: From pump.fun and Jupiter APIs
- **PNL Display**: Shows your position on token detail page when holding

## Design

- **Custom Font**: SF Pro Rounded Semibold applied globally across all screens and components
- Pure black theme (#000) matching Pump.fun style
- Green accent (#00ff88) for positive values and CTAs
- Mini SVG price charts on token rows
- Bottom tab bar with 5 tabs
- Balance bar on home/search screens
- Heavy haptic feedback on successful swaps
