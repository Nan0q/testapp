import React, { useState, useMemo, useEffect, useRef } from 'react';
import { View, Text, ScrollView, Pressable, Dimensions, ActivityIndicator, Alert, Linking } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronLeft,
  Share,
  Star,
  X,
  Copy,
  Globe,
  RefreshCw,
  ChevronRight,
  ExternalLink,
} from 'lucide-react-native';
import Svg, { Path, Rect, Line, Circle, Defs, LinearGradient as LinearGradientSvg, Stop } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { formatPrice, formatMarketCap, formatVolume } from '@/lib/dexscreener';
import { getPFPFromSeed } from '@/lib/burst-pfps';
import { fetchPumpFunToken, TokenRecord, SOL_PRICE_USD, connectPumpPortal, subscribeToTrades, subscribeToConnection, subscribeToTokenTrades, TradeData } from '@/lib/pumpportal';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/lib/theme-store';
import { useMainWallet } from '@/lib/wallet-store';
import { useFavoritesStore, useIsFavorite } from '@/lib/favorites-store';
import * as Sharing from 'expo-sharing';

import Animated, { useSharedValue, useAnimatedStyle, withRepeat, withTiming, Easing as REasing } from 'react-native-reanimated';

// Skeleton pulse component
function SkeletonPulse({ width, height, borderRadius = 8, style }: { width: number | string; height: number; borderRadius?: number; style?: any }) {
  const opacity = useSharedValue(0.3);

  useEffect(() => {
    opacity.value = withRepeat(
      withTiming(0.7, { duration: 800, easing: REasing.inOut(REasing.ease) }),
      -1,
      true
    );
  }, []);

  const animStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View style={[{ width: width as any, height, borderRadius, backgroundColor: '#2c2c2e' }, animStyle, style]} />
  );
}

const triggerHaptic = () => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
};

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CHART_WIDTH = SCREEN_WIDTH - 8; // Almost edge-to-edge, just 4px on each side
const CHART_HEIGHT = 280;

// Chain icons
const chainIcons: Record<string, any> = {
  solana: require('../../../assets/images/chain-solana.jpg'),
  ethereum: require('../../../assets/images/chain-eth.jpg'),
  base: require('../../../assets/images/chain-base.jpg'),
  bsc: require('../../../assets/images/chain-bnb.jpg'),
  pumpfun: require('../../../assets/images/pumpfun-logo.png'),
};

// Fetch token data from DexScreener or pump.fun
async function fetchTokenData(tokenAddress: string) {
  console.log('[TokenDetail] Fetching data for:', tokenAddress);

  // Try DexScreener first since it's usually faster and more reliable
  const dexScreenerData = await fetchDexScreenerData(tokenAddress);
  if (dexScreenerData) {
    console.log('[TokenDetail] Got DexScreener data');
    return dexScreenerData;
  }

  // Fall back to pump.fun only if DexScreener fails
  try {
    const pumpToken = await fetchPumpFunToken(tokenAddress);
    if (pumpToken) {
      console.log('[TokenDetail] Got pump.fun data:', pumpToken.symbol);
      const marketCapUsd = pumpToken.marketCapUsd || (pumpToken.marketCapSol || 0) * SOL_PRICE_USD;
      const priceUsd = marketCapUsd / 1_000_000_000;

      return {
        address: tokenAddress,
        name: pumpToken.name,
        symbol: pumpToken.symbol,
        chainId: 'solana',
        priceUsd,
        priceChange: {
          h1: 0,
          h6: 0,
          h24: 0,
        },
        volume: {
          h1: 0,
          h6: 0,
          h24: pumpToken.volume || 0,
        },
        liquidity: 0,
        marketCap: marketCapUsd,
        fdv: marketCapUsd,
        pairAddress: '',
        dexId: 'pump.fun',
        url: `https://pump.fun/${tokenAddress}`,
        imageUrl: pumpToken.image || '',
        websites: [],
        socials: [],
        txns: {
          h1: { buys: 0, sells: 0 },
          h6: { buys: 0, sells: 0 },
          h24: { buys: 0, sells: 0 },
        },
        pairCreatedAt: pumpToken.createdAt,
        isPumpFun: true,
        pumpFunProgress: pumpToken.progress,
        pumpFunStatus: pumpToken.status,
      };
    }
  } catch {
    // silent
  }

  console.log('[TokenDetail] No data found from either source');
  return null;
}

// Fetch historical price data from DexScreener
async function fetchPriceHistory(tokenAddress: string): Promise<{ value: number; timestamp: number }[]> {
  try {
    // DexScreener doesn't have a direct price history API, so we use their pairs endpoint
    // and Birdeye for historical data
    const response = await fetch(`https://public-api.birdeye.so/defi/history_price?address=${tokenAddress}&type=15m&time_to=${Math.floor(Date.now() / 1000)}&time_from=${Math.floor((Date.now() - 3600000) / 1000)}`, {
      headers: {
        'X-API-KEY': 'public', // Birdeye public API
      }
    });

    if (!response.ok) {
      console.log('[TokenDetail] Birdeye history failed, trying pump.fun');
      // Fallback to pump.fun trades API for recent price points
      const pumpResponse = await fetch(`https://frontend-api.pump.fun/trades/all/${tokenAddress}?limit=100`);
      if (pumpResponse.ok) {
        const trades = await pumpResponse.json();
        if (Array.isArray(trades) && trades.length > 0) {
          // Convert trades to price points (oldest first)
          const points = trades.reverse().map((trade: any) => ({
            value: (trade.sol_amount / trade.token_amount) * 200, // Rough USD conversion
            timestamp: new Date(trade.timestamp).getTime(),
          }));
          console.log(`[TokenDetail] Got ${points.length} price points from pump.fun trades`);
          return points;
        }
      }
      return [];
    }

    const data = await response.json();
    if (data.data?.items) {
      const points = data.data.items.map((item: any) => ({
        value: item.value,
        timestamp: item.unixTime * 1000,
      }));
      console.log(`[TokenDetail] Got ${points.length} price points from Birdeye`);
      return points;
    }
    return [];
  } catch (e) {
    console.log('[TokenDetail] Price history fetch failed:', e);
    return [];
  }
}

// Fetch from DexScreener API
async function fetchDexScreenerData(tokenAddress: string) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000); // 5s timeout

    const response = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${tokenAddress}`, {
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) {
      return null;
    }

    const data = await response.json();
    const pairs = data.pairs || [];

    if (pairs.length > 0) {
      // Sort by liquidity and get the best one
      pairs.sort((a: any, b: any) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));
      const bestPair = pairs[0];

      return {
        address: tokenAddress,
        name: bestPair.baseToken.name,
        symbol: bestPair.baseToken.symbol,
        chainId: bestPair.chainId,
        priceUsd: parseFloat(bestPair.priceUsd || '0'),
        priceChange: {
          h1: bestPair.priceChange?.h1 || 0,
          h6: bestPair.priceChange?.h6 || 0,
          h24: bestPair.priceChange?.h24 || 0,
        },
        volume: {
          h1: bestPair.volume?.h1 || 0,
          h6: bestPair.volume?.h6 || 0,
          h24: bestPair.volume?.h24 || 0,
        },
        liquidity: bestPair.liquidity?.usd || 0,
        marketCap: bestPair.marketCap || bestPair.fdv || 0,
        fdv: bestPair.fdv || 0,
        pairAddress: bestPair.pairAddress,
        dexId: bestPair.dexId,
        url: bestPair.url,
        imageUrl: bestPair.info?.imageUrl || '',
        websites: bestPair.info?.websites || [],
        socials: bestPair.info?.socials || [],
        txns: {
          h1: bestPair.txns?.h1 || { buys: 0, sells: 0 },
          h6: bestPair.txns?.h6 || { buys: 0, sells: 0 },
          h24: bestPair.txns?.h24 || { buys: 0, sells: 0 },
        },
        pairCreatedAt: bestPair.pairCreatedAt,
        isPumpFun: bestPair.dexId === 'pumpfun' || tokenAddress.toLowerCase().endsWith('pump'),
        pumpFunProgress: undefined,
        pumpFunStatus: undefined,
      };
    }

    return null;
  } catch (e) {
    console.log('[TokenDetail] DexScreener fetch failed:', e);
    return null;
  }
}

// Generate line chart data for gifted charts
function generateLineChartData(basePrice: number, points: number = 60, timeFilter: string = '1H') {
  const data: { value: number }[] = [];
  let value = basePrice;

  // Different seed for different time frames
  const seedOffset = timeFilter === '1H' ? 0 : timeFilter === '4H' ? 100 : timeFilter === '1D' ? 200 : timeFilter === '7D' ? 300 : timeFilter === '6M' ? 400 : 500;

  for (let i = 0; i < points; i++) {
    const trend = Math.sin((i + seedOffset) * 0.08) * 0.02;
    const noise = (Math.sin((i + seedOffset) * 1.7) * 0.5 + Math.cos((i + seedOffset) * 0.3) * 0.5) * 0.03;

    value = value * (1 + trend + noise);
    value = Math.max(basePrice * 0.7, Math.min(basePrice * 1.4, value));

    data.push({ value });
  }
  return data;
}

// Generate candlestick data
interface CandleData {
  open: number;
  high: number;
  low: number;
  close: number;
  timestamp?: number;
}

// Live price point for real-time charts
interface LivePricePoint {
  price: number;
  timestamp: number;
  txType: 'buy' | 'sell';
}

function generateCandleData(basePrice: number, candleCount: number = 60, timeFilter: string = '1H'): CandleData[] {
  const data: CandleData[] = [];
  let price = basePrice;

  const seedOffset = timeFilter === '1H' ? 0 : timeFilter === '4H' ? 50 : timeFilter === '1D' ? 100 : timeFilter === '7D' ? 150 : timeFilter === '6M' ? 200 : 250;

  for (let i = 0; i < candleCount; i++) {
    const volatility = 0.025 + Math.sin((i + seedOffset) * 0.3) * 0.015;
    const trend = Math.sin((i + seedOffset) * 0.1) * 0.02;

    const open = price;
    const change = (Math.sin((i + seedOffset) * 1.5) * 0.5 + Math.cos((i + seedOffset) * 0.7) * 0.5) * volatility + trend;
    const close = open * (1 + change);

    const wickUp = Math.abs(Math.sin((i + seedOffset) * 2.3)) * volatility * 0.6;
    const wickDown = Math.abs(Math.cos((i + seedOffset) * 1.9)) * volatility * 0.6;

    const high = Math.max(open, close) * (1 + wickUp);
    const low = Math.min(open, close) * (1 - wickDown);

    data.push({ open, high, low, close });

    price = close;
    price = Math.max(basePrice * 0.5, Math.min(basePrice * 1.8, price));
  }
  return data;
}

// Convert live price points to line chart data
function livePricesToLineData(livePrices: LivePricePoint[], basePrice: number, maxPoints: number = 60): { value: number }[] {
  if (livePrices.length === 0) {
    // Return base price if no live data yet
    return [{ value: basePrice }];
  }

  // If we have fewer points than max, pad the beginning with the first price
  const data: { value: number }[] = [];
  const firstPrice = livePrices[0]?.price || basePrice;

  if (livePrices.length < maxPoints) {
    const padding = maxPoints - livePrices.length;
    for (let i = 0; i < padding; i++) {
      data.push({ value: firstPrice });
    }
  }

  // Add live prices
  for (const point of livePrices.slice(-maxPoints)) {
    data.push({ value: point.price });
  }

  return data;
}

// Convert live price points to candle data (group by time intervals)
function livePricesToCandleData(livePrices: LivePricePoint[], basePrice: number, candleCount: number = 40): CandleData[] {
  if (livePrices.length === 0) {
    return [{ open: basePrice, high: basePrice, low: basePrice, close: basePrice }];
  }

  // Group prices into candles (each candle = ~3 trades or time-based)
  const tradesPerCandle = Math.max(1, Math.ceil(livePrices.length / candleCount));
  const candles: CandleData[] = [];

  for (let i = 0; i < livePrices.length; i += tradesPerCandle) {
    const candlePrices = livePrices.slice(i, i + tradesPerCandle);
    if (candlePrices.length === 0) continue;

    const prices = candlePrices.map(p => p.price);
    const open = prices[0];
    const close = prices[prices.length - 1];
    const high = Math.max(...prices);
    const low = Math.min(...prices);

    candles.push({ open, high, low, close, timestamp: candlePrices[0].timestamp });
  }

  // Pad with base candles if needed
  const firstPrice = candles[0]?.open || basePrice;
  while (candles.length < candleCount) {
    candles.unshift({ open: firstPrice, high: firstPrice, low: firstPrice, close: firstPrice });
  }

  return candles.slice(-candleCount);
}

// Custom Candlestick Chart Component
function CandlestickChart({ data, primaryColor, dangerColor }: { data: CandleData[]; primaryColor: string; dangerColor: string }) {
  if (!data || data.length < 2) return null;

  const allPrices = data.flatMap(c => [c.high, c.low]);
  const minPrice = Math.min(...allPrices);
  const maxPrice = Math.max(...allPrices);
  const priceRange = maxPrice - minPrice;

  // Add 10% padding
  const paddedMin = minPrice - priceRange * 0.1;
  const paddedMax = maxPrice + priceRange * 0.1;
  const paddedRange = paddedMax - paddedMin;

  const chartPadding = 4;
  const chartInnerWidth = CHART_WIDTH - chartPadding * 2;
  const chartInnerHeight = CHART_HEIGHT - 20;

  const candleWidth = (chartInnerWidth / data.length) * 0.7;
  const candleSpacing = chartInnerWidth / data.length;

  const getY = (price: number) => {
    return 10 + chartInnerHeight * (1 - (price - paddedMin) / paddedRange);
  };

  return (
    <View style={{ width: CHART_WIDTH, height: CHART_HEIGHT }}>
      <Svg width={CHART_WIDTH} height={CHART_HEIGHT}>
        {data.map((candle, i) => {
          const x = chartPadding + i * candleSpacing + candleSpacing / 2;
          const isGreen = candle.close >= candle.open;
          const color = isGreen ? primaryColor : dangerColor;

          const highY = getY(candle.high);
          const lowY = getY(candle.low);
          const openY = getY(candle.open);
          const closeY = getY(candle.close);

          const bodyTop = Math.min(openY, closeY);
          const bodyHeight = Math.max(Math.abs(closeY - openY), 1);

          return (
            <React.Fragment key={i}>
              {/* Wick line from high to low */}
              <Line
                x1={x}
                y1={highY}
                x2={x}
                y2={lowY}
                stroke={color}
                strokeWidth={1}
              />
              {/* Candle body */}
              <Rect
                x={x - candleWidth / 2}
                y={bodyTop}
                width={candleWidth}
                height={bodyHeight}
                fill={color}
              />
            </React.Fragment>
          );
        })}
      </Svg>
    </View>
  );
}

// Custom Line Chart Component
function CustomLineChart({ data, isPositive, primaryColor, dangerColor }: { data: { value: number }[]; isPositive: boolean; primaryColor: string; dangerColor: string }) {
  if (!data || data.length < 2) return null;

  const values = data.map(d => d.value);
  const minValue = Math.min(...values);
  const maxValue = Math.max(...values);
  const valueRange = maxValue - minValue;

  // Add 10% padding
  const paddedMin = minValue - valueRange * 0.1;
  const paddedMax = maxValue + valueRange * 0.1;
  const paddedRange = paddedMax - paddedMin;

  const chartHeight = CHART_HEIGHT - 20;
  const color = isPositive ? primaryColor : dangerColor;
  const dotRadius = 5;

  // Generate path points - leave space for the end dot
  const points = data.map((d, i) => {
    const x = dotRadius + (i / (data.length - 1)) * (CHART_WIDTH - dotRadius * 2);
    const y = 10 + chartHeight * (1 - (d.value - paddedMin) / paddedRange);
    return { x, y };
  });

  // Create smooth curve path
  let pathD = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1] || curr;
    const prevPrev = points[i - 2] || prev;

    const tension = 0.3;
    const cp1x = prev.x + (curr.x - prevPrev.x) * tension;
    const cp1y = prev.y + (curr.y - prevPrev.y) * tension;
    const cp2x = curr.x - (next.x - prev.x) * tension;
    const cp2y = curr.y - (next.y - prev.y) * tension;

    pathD += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${curr.x} ${curr.y}`;
  }

  // Create area fill path
  const lastPoint = points[points.length - 1];
  const firstPoint = points[0];
  const areaPathD = pathD + ` L ${lastPoint.x} ${CHART_HEIGHT} L ${firstPoint.x} ${CHART_HEIGHT} Z`;

  return (
    <View style={{ width: CHART_WIDTH, height: CHART_HEIGHT }}>
      <Svg width={CHART_WIDTH} height={CHART_HEIGHT}>
        <Defs>
          <LinearGradientSvg id="areaGradient" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={color} stopOpacity="0.25" />
            <Stop offset="100%" stopColor={color} stopOpacity="0" />
          </LinearGradientSvg>
        </Defs>

        {/* Area fill */}
        <Path d={areaPathD} fill="url(#areaGradient)" />

        {/* Line */}
        <Path
          d={pathD}
          stroke={color}
          strokeWidth={2}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* End dot */}
        <Circle cx={lastPoint.x} cy={lastPoint.y} r={dotRadius} fill={color} />
      </Svg>
    </View>
  );
}

function ChainBadge({ chainId, borderColor }: { chainId: string; borderColor: string }) {
  const icon = chainIcons[chainId];
  if (!icon) return null;

  return (
    <View style={{
      position: 'absolute',
      bottom: -2,
      right: -2,
      width: 14,
      height: 14,
      borderRadius: 7,
      borderWidth: 2,
      borderColor: borderColor,
      overflow: 'hidden',
    }}>
      <Image source={icon} style={{ width: 10, height: 10 }} cachePolicy="memory-disk" />
    </View>
  );
}

// Circular progress ring component for pump.fun tokens
function CircularProgress({ progress, size, strokeWidth, color, backgroundColor }: {
  progress: number;
  size: number;
  strokeWidth: number;
  color: string;
  backgroundColor: string;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const strokeDashoffset = circumference - (progress / 100) * circumference;

  return (
    <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
      {/* Background circle */}
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        stroke={backgroundColor}
        strokeWidth={strokeWidth}
        fill="transparent"
      />
      {/* Progress circle */}
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        stroke={color}
        strokeWidth={strokeWidth}
        fill="transparent"
        strokeDasharray={circumference}
        strokeDashoffset={strokeDashoffset}
        strokeLinecap="round"
      />
    </Svg>
  );
}

// Seeded random function to generate consistent but unique data per token
function seededRandom(seed: string, salt: number = 0): number {
  let hash = salt;
  for (let i = 0; i < seed.length; i++) {
    const char = seed.charCodeAt(i);
    hash = ((hash << 5) - hash) + char + (i * 17);
    hash = hash & hash;
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return Math.abs(hash);
}

// Real display names for the ~25% who set up their profile
const holderRealNames = [
  'remus', 'wrld', 'asta', 'Binkieee', 'Greed', 'UltraUtility', 'hotlneblng', 'memelNC', 'OTONIZUKA',
  'CryptoKing', 'MoonBoy', 'GemFinder', 'ChartWizard', 'SolMaxi', 'DegenLord',
  'AlphaHunter', 'PumpMaster', 'WhaleKing', 'DiamondHands', 'YieldFarmer',
];

// Word parts for generating Xbox-style gamertag usernames
const holderAdjectives = [
  'Cool', 'Swift', 'Silent', 'Lucky', 'Brave', 'Tiny', 'Wild', 'Chill', 'Fast', 'Sneaky',
  'Bold', 'Lazy', 'Sharp', 'Calm', 'Loud', 'Dark', 'Neon', 'Slick', 'Raw', 'Hype',
  'Mega', 'Ultra', 'Super', 'Epic', 'Lit', 'Dope', 'Prime', 'Rare', 'Vivid', 'Fuzzy',
];
const holderNouns = [
  'Frog', 'Wolf', 'Bear', 'Hawk', 'Fox', 'Shark', 'Tiger', 'Panda', 'Cobra', 'Eagle',
  'Ape', 'Lion', 'Moose', 'Goat', 'Whale', 'Viper', 'Raven', 'Lynx', 'Bison', 'Gecko',
  'Falcon', 'Otter', 'Rhino', 'Squid', 'Yeti', 'Drake', 'Mantis', 'Pixel', 'Bolt', 'Nova',
];

// Generate an Xbox-style random username from a seed
function generateRandomUsername(seed: number): string {
  let s = Math.abs(seed) || 1;
  s = (s * 16807 + 13) % 2147483647;
  const adj = holderAdjectives[s % holderAdjectives.length];
  s = (s * 16807 + 13) % 2147483647;
  const noun = holderNouns[s % holderNouns.length];
  s = (s * 16807 + 13) % 2147483647;
  const num = s % 999;
  return `${adj}${noun}${num}`;
}

const holderBios = [
  'keep swimmin', '', 'degen trader | solana maxi', 'aping into everything', '', 'new here',
  'been in crypto since 2017. not leaving.', '', 'buying dips selling rips', '',
  'diamond hands only', 'WAGMI', 'full-time trader', '', 'early to everything',
];

// Generate holders based on token address for variety
function generateHolders(tokenAddress: string) {
  const holders = [];
  const numHolders = 10 + (seededRandom(tokenAddress, 999) % 15); // 10-25 holders per token

  for (let i = 0; i < numHolders; i++) {
    const nameSeed = seededRandom(tokenAddress, i * 100);

    // ~25% have a real profile, ~75% wallet address
    const hasRealProfile = (nameSeed % 100) < 25;
    let name: string;
    if (hasRealProfile) {
      name = holderRealNames[nameSeed % holderRealNames.length];
    } else {
      name = generateRandomUsername(nameSeed);
    }

    // Randomize all values based on token + holder index
    const avatarSeed = seededRandom(tokenAddress, i * 200);
    const valueSeed = seededRandom(tokenAddress, i * 300);
    const followersSeed = seededRandom(tokenAddress, i * 400);
    const ageSeed = seededRandom(tokenAddress, i * 500);
    const holdingSeed = seededRandom(tokenAddress, i * 600);
    const bioSeed = seededRandom(tokenAddress, i * 700);
    const positionSeed = seededRandom(tokenAddress, i * 800);

    // Random value ($500 - $40K)
    const value = 500 + (valueSeed % 39500);
    // Random followers (0 - 500)
    const followers = followersSeed % 500;
    // Random age (1min - 10min)
    const ageMinutes = 1 + (ageSeed % 10);
    const age = `${ageMinutes}min`;
    // Random holding ($50 - $5K) - decreases with rank
    const holdingBase = 50 + (holdingSeed % 4950);
    const holdingDecay = Math.max(0.2, 1 - (i * 0.08));
    const holding = holdingBase * holdingDecay;
    // Random percent (0.5% - 8%) - decreases with rank
    const percentBase = 0.5 + ((holdingSeed % 750) / 100);
    const percent = percentBase * holdingDecay;
    // Random bio - only real profile users have bios
    const hasBio = hasRealProfile && (bioSeed % 10) < 6;
    const bio = hasBio ? holderBios[bioSeed % holderBios.length] : '';
    // Random position count (0 - 10)
    const positionCount = positionSeed % 11;

    holders.push({
      id: `${tokenAddress.slice(-4)}_${i + 1}`,
      name,
      avatar: getPFPFromSeed(avatarSeed),
      value: `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\.00$/, '')}${value >= 1000 ? '' : ''}`.replace(/,(\d{3}\.\d{2})$/, '.$1K').replace(/\$(\d+),(\d{3})(\.\d{2})?$/, (_, a, b) => `$${(parseInt(a) + parseInt(b) / 1000).toFixed(2)}K`),
      followers,
      age,
      holding: `$${holding.toFixed(2)}`,
      percent: `${percent.toFixed(2)}%`,
      bio,
      positionCount,
    });
  }

  return holders;
}

// Format time ago
function formatTimeAgo(timestamp: number): string {
  const now = Date.now();
  const diff = now - timestamp;
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (days > 0) return `${days}d ago`;
  if (hours > 0) return `${hours}h ago`;
  if (minutes > 0) return `${minutes}m ago`;
  return 'Just now';
}

// Truncate address
function truncateAddress(address: string): string {
  if (!address) return '';
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export default function TokenDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const mainWallet = useMainWallet();

  // Favorites
  const isFavorite = useIsFavorite(id || '');
  const toggleFavorite = useFavoritesStore((s) => s.toggleFavorite);

  const [selectedTimeFilter, setSelectedTimeFilter] = useState('1H');
  const [selectedTab, setSelectedTab] = useState<'holders' | 'about'>('holders');
  const [showBanner, setShowBanner] = useState(false);
  const [chartType, setChartType] = useState<'line' | 'candle'>('line');
  const [wsConnected, setWsConnected] = useState(false);
  // Live market cap from PumpPortal WebSocket
  const [liveMarketCap, setLiveMarketCap] = useState<number | null>(null);
  // Historical price points (fetched on load)
  const [historicalPrices, setHistoricalPrices] = useState<{ value: number; timestamp: number }[]>([]);
  // Live price points for real-time chart
  const [livePrices, setLivePrices] = useState<LivePricePoint[]>([]);
  const livePricesRef = useRef<LivePricePoint[]>([]);

  // Check if user holds this token
  const userHolding = useMemo(() => {
    if (!mainWallet?.tokens || !id) return null;
    return mainWallet.tokens.find(t => t.mint === id);
  }, [mainWallet?.tokens, id]);

  // Generate random holders for this specific token
  const tokenHolders = useMemo(() => {
    return generateHolders(id || 'default');
  }, [id]);

  // Connect to PumpPortal WebSocket for real-time market cap updates
  useEffect(() => {
    if (!id) return;

    connectPumpPortal();

    // Subscribe to connection state changes
    const unsubConnection = subscribeToConnection((connected) => {
      setWsConnected(connected);
    });

    // Subscribe to trade updates for this token
    const unsubTrades = subscribeToTrades((trade: TradeData) => {
      if (trade.mint === id && trade.marketCapSol > 0) {
        const marketCapUsd = trade.marketCapSol * SOL_PRICE_USD;
        setLiveMarketCap(marketCapUsd);

        // Calculate price from market cap (assuming 1B total supply for pump.fun)
        const priceUsd = marketCapUsd / 1_000_000_000;

        // Add to live prices for chart
        const newPoint: LivePricePoint = {
          price: priceUsd,
          timestamp: Date.now(),
          txType: trade.txType,
        };

        // Keep last 100 price points
        livePricesRef.current = [...livePricesRef.current, newPoint].slice(-100);
        setLivePrices([...livePricesRef.current]);
      }
    });

    // Subscribe to trades for this specific token
    subscribeToTokenTrades([id]);

    return () => {
      unsubConnection();
      unsubTrades();
    };
  }, [id]);

  // Fetch real token data - market cap updates come via PumpPortal WebSocket
  const { data: token, isLoading, error, isFetching, dataUpdatedAt } = useQuery({
    queryKey: ['token-detail', id],
    queryFn: () => fetchTokenData(id || ''),
    enabled: !!id,
    staleTime: 30000,
    refetchInterval: 60000,
    refetchIntervalInBackground: false,
    gcTime: 5 * 60 * 1000, // Keep in cache for 5 minutes
  });

  // Fetch historical prices when token loads
  useEffect(() => {
    if (!id) return;

    const loadHistory = async () => {
      console.log('[TokenDetail] Fetching price history for', id);
      const history = await fetchPriceHistory(id);
      if (history.length > 0) {
        setHistoricalPrices(history);
        console.log('[TokenDetail] Loaded', history.length, 'historical price points');
      }
    };

    loadHistory();
  }, [id]);

  // Initialize live prices with initial price when token data loads
  useEffect(() => {
    if (token?.priceUsd && livePricesRef.current.length === 0) {
      const initialPoint: LivePricePoint = {
        price: token.priceUsd,
        timestamp: Date.now(),
        txType: 'buy',
      };
      livePricesRef.current = [initialPoint];
      setLivePrices([initialPoint]);
    }
  }, [token?.priceUsd]);

  // Use historical + live data for charts
  const basePrice = token?.priceUsd || 0.001;

  // Combine historical prices with live prices
  const combinedPrices = useMemo(() => {
    const combined: { value: number; timestamp: number }[] = [];

    // Add historical prices
    if (historicalPrices.length > 0) {
      combined.push(...historicalPrices);
    }

    // Add live prices (convert from LivePricePoint format)
    if (livePrices.length > 0) {
      for (const lp of livePrices) {
        combined.push({ value: lp.price, timestamp: lp.timestamp });
      }
    }

    // If no data at all, use base price
    if (combined.length === 0 && basePrice > 0) {
      combined.push({ value: basePrice, timestamp: Date.now() });
    }

    return combined;
  }, [historicalPrices, livePrices, basePrice]);

  const lineChartData = useMemo(() => {
    if (combinedPrices.length > 1) {
      // Take last 60 points for the chart
      const points = combinedPrices.slice(-60);
      return points.map(p => ({ value: p.value }));
    }
    // Fallback to generated data if no real data
    return generateLineChartData(basePrice, 60, selectedTimeFilter);
  }, [combinedPrices, basePrice, selectedTimeFilter]);

  const candleChartData = useMemo(() => {
    if (combinedPrices.length > 5) {
      // Group combined prices into candles
      const prices = combinedPrices.map(p => ({ price: p.value, timestamp: p.timestamp, txType: 'buy' as const }));
      return livePricesToCandleData(prices, basePrice, 40);
    }
    return generateCandleData(basePrice, 40, selectedTimeFilter);
  }, [combinedPrices, basePrice, selectedTimeFilter]);

  // Calculate price change based on combined data (historical + live)
  const currentPrice = combinedPrices.length > 0 ? combinedPrices[combinedPrices.length - 1].value : basePrice;
  const firstPrice = combinedPrices.length > 0 ? combinedPrices[0].value : basePrice;
  const livePriceChange = firstPrice > 0 ? ((currentPrice - firstPrice) / firstPrice) * 100 : 0;

  const priceChange = livePrices.length > 1 ? livePriceChange : (
    selectedTimeFilter === '1H' ? (token?.priceChange.h1 || 0) :
    selectedTimeFilter === '4H' ? (token?.priceChange.h6 || 0) :
    (token?.priceChange.h24 || 0)
  );
  const isPositive = priceChange >= 0;

  const timeFilters = ['1H', '4H', '1D', '7D', '6M', 'ALL'];

  const handleCopyAddress = async () => {
    triggerHaptic();
    if (id) {
      await Clipboard.setStringAsync(id);
    }
  };

  const handleToggleFavorite = () => {
    triggerHaptic();
    if (!token || !id) return;
    toggleFavorite({
      address: id,
      name: token.name,
      symbol: token.symbol,
      imageUrl: token.imageUrl || '',
      chainId: token.chainId,
    });
  };

  const handleShare = async () => {
    triggerHaptic();
    if (!token || !id) return;

    const shareMessage = `Check out ${token.name} (${token.symbol}) - ${formatPrice(token.priceUsd)}\n\nhttps://dexscreener.com/${token.chainId}/${id}`;

    try {
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        // On iOS/Android we use the native share sheet via Clipboard + Alert workaround
        // since expo-sharing requires a file
        await Clipboard.setStringAsync(shareMessage);
        Alert.alert(
          'Share',
          `${token.name} (${token.symbol})\n\nLink copied to clipboard!`,
          [{ text: 'OK' }]
        );
      } else {
        await Clipboard.setStringAsync(shareMessage);
        Alert.alert('Copied', 'Token info copied to clipboard');
      }
    } catch (error) {
      await Clipboard.setStringAsync(shareMessage);
      Alert.alert('Copied', 'Token info copied to clipboard');
    }
  };

  if (isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <SafeAreaView className="flex-1" edges={['top']}>
          {/* Skeleton Header */}
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8 }}>
            <Pressable onPress={() => { triggerHaptic(); router.back(); }} className="active:opacity-60" style={{ width: 36, height: 40, justifyContent: 'center' }}>
              <ChevronLeft size={28} color={colors.text} strokeWidth={1.5} />
            </Pressable>
            <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginLeft: 4 }}>
              <SkeletonPulse width={32} height={32} borderRadius={16} />
              <View style={{ marginLeft: 8 }}>
                <SkeletonPulse width={100} height={16} borderRadius={4} />
                <SkeletonPulse width={60} height={12} borderRadius={4} style={{ marginTop: 4 }} />
              </View>
            </View>
          </View>
          {/* Skeleton Price */}
          <View style={{ paddingHorizontal: 16, marginTop: 8 }}>
            <SkeletonPulse width={160} height={32} borderRadius={6} />
            <SkeletonPulse width={100} height={14} borderRadius={4} style={{ marginTop: 6 }} />
          </View>
          {/* Skeleton Chart */}
          <View style={{ paddingHorizontal: 4, marginTop: 16 }}>
            <SkeletonPulse width={'100%' as any} height={CHART_HEIGHT} borderRadius={12} />
          </View>
          {/* Skeleton Time Filters */}
          <View style={{ flexDirection: 'row', paddingHorizontal: 16, marginTop: 16, justifyContent: 'space-between' }}>
            {[1,2,3,4,5,6].map(i => (
              <SkeletonPulse key={i} width={40} height={28} borderRadius={6} />
            ))}
          </View>
          {/* Skeleton Holders */}
          <View style={{ paddingHorizontal: 16, marginTop: 24 }}>
            {[1,2,3,4].map(i => (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 16 }}>
                <SkeletonPulse width={44} height={44} borderRadius={22} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <SkeletonPulse width={120} height={16} borderRadius={4} />
                  <SkeletonPulse width={80} height={12} borderRadius={4} style={{ marginTop: 4 }} />
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <SkeletonPulse width={60} height={16} borderRadius={4} />
                  <SkeletonPulse width={40} height={12} borderRadius={4} style={{ marginTop: 4 }} />
                </View>
              </View>
            ))}
          </View>
        </SafeAreaView>
      </View>
    );
  }

  if (error || !token) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <SafeAreaView className="flex-1" edges={['top']}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8 }}>
            <Pressable onPress={() => { triggerHaptic(); router.back(); }} className="active:opacity-60">
              <ChevronLeft size={28} color={colors.text} strokeWidth={1.5} />
            </Pressable>
          </View>
          <View className="flex-1 items-center justify-center px-8">
            <Text style={{ color: colors.danger, fontSize: 17, textAlign: 'center' , fontFamily: 'SFProRounded-Semibold'}}>Failed to load token data</Text>
            <Pressable
              style={{ marginTop: 16, backgroundColor: colors.card, paddingHorizontal: 24, paddingVertical: 14, borderRadius: 12 }}
              onPress={() => { triggerHaptic(); router.back(); }}
            >
              <Text style={{ color: colors.text, fontSize: 17, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>Go Back</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </View>
    );
  }

  const txns = selectedTimeFilter === '1H' ? token.txns.h1 :
               selectedTimeFilter === '4H' ? token.txns.h6 : token.txns.h24;
  const totalTxns = txns.buys + txns.sells;
  const buyPercent = totalTxns > 0 ? (txns.buys / totalTxns) * 100 : 50;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaView className="flex-1" edges={['top']}>
        {/* Header */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8 }}>
          <Pressable
            onPress={() => { triggerHaptic(); router.back(); }}
            style={{ width: 36, height: 40, alignItems: 'flex-start', justifyContent: 'center' }}
            className="active:opacity-60"
          >
            <ChevronLeft size={28} color={colors.text} strokeWidth={1.5} />
          </Pressable>

          <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 12 }}>
            <View style={{
              position: 'relative',
              width: token.isPumpFun ? 42 : 32,
              height: token.isPumpFun ? 42 : 32,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              {/* Circular progress ring for pump.fun tokens */}
              {token.isPumpFun && typeof token.pumpFunProgress === 'number' && (
                <CircularProgress
                  progress={token.pumpFunProgress}
                  size={42}
                  strokeWidth={3}
                  color="#5FCB87"
                  backgroundColor={colors.backgroundTertiary}
                />
              )}
              {token.imageUrl ? (
                <Image
                  source={{ uri: token.imageUrl }}
                  style={{ width: 32, height: 32, borderRadius: 16 }}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  transition={100}
                />
              ) : (
                <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: colors.textSecondary, fontWeight: '600', fontSize: 12 , fontFamily: 'SFProRounded-Semibold'}}>{token.symbol.slice(0, 2)}</Text>
                </View>
              )}
              <ChainBadge chainId={token.isPumpFun ? 'pumpfun' : token.chainId} borderColor={colors.background} />
            </View>
            <View style={{ marginLeft: 8, flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15, letterSpacing: -0.4 , fontFamily: 'SFProRounded-Semibold'}} numberOfLines={1}>{token.name}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 1 }}>
                <Text style={{ color: colors.textSecondary, fontSize: 12, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>{token.symbol}</Text>
                <Text style={{ color: colors.textTertiary, fontSize: 12, marginHorizontal: 4 , fontFamily: 'SFProRounded-Semibold'}}>|</Text>
                <Pressable
                  onPress={handleCopyAddress}
                  style={{ flexDirection: 'row', alignItems: 'center' }}
                  className="active:opacity-60"
                >
                  <Text style={{ color: colors.textSecondary, fontSize: 12, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>...{id?.slice(-6)}</Text>
                  <Copy size={10} color={colors.textSecondary} strokeWidth={2} style={{ marginLeft: 4 }} />
                </Pressable>
              </View>
            </View>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Pressable
              onPress={handleToggleFavorite}
              style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}
              className="active:opacity-60"
            >
              <Star
                size={20}
                color={isFavorite ? '#FFD700' : colors.text}
                strokeWidth={1.5}
                fill={isFavorite ? '#FFD700' : 'transparent'}
              />
            </Pressable>
            <Pressable
              onPress={handleShare}
              style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}
              className="active:opacity-60"
            >
              <Share size={20} color={colors.text} strokeWidth={1.5} />
            </Pressable>
          </View>
        </View>

        {/* Promo Banner */}
        {showBanner && (
          <View style={{ marginHorizontal: 16, marginBottom: 12, position: 'relative' }}>
            <LinearGradient
              colors={['#f5a623', '#f7b84a', '#f5a623']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={{ borderRadius: 20, paddingVertical: 10, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{ color: '#000', fontWeight: '600', fontSize: 14, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>Make a trade to kick off your streak!</Text>
            </LinearGradient>
            <Pressable
              onPress={() => { triggerHaptic(); setShowBanner(false); }}
              style={{ position: 'absolute', right: 8, top: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: 8 }}
              className="active:opacity-60"
            >
              <X size={16} color="#000" strokeWidth={2.5} />
            </Pressable>
          </View>
        )}

        <ScrollView className="flex-1" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 100 }}>
          {/* Price Info */}
          <View style={{ paddingHorizontal: 16, marginBottom: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
              <View>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={{ color: colors.text, fontSize: 26, fontWeight: '700', letterSpacing: -0.5 , fontFamily: 'SFProRounded-Bold'}}>
                    {formatPrice(token.priceUsd)}
                  </Text>
                  {/* Live indicator - shows WebSocket connection status */}
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 8, backgroundColor: wsConnected ? '#1a3d1a' : '#3d1a1a', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                    <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: wsConnected ? colors.primary : colors.danger, marginRight: 4 }} />
                    <Text style={{ color: wsConnected ? colors.primary : colors.danger, fontSize: 10, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>{wsConnected ? 'LIVE' : 'CONNECTING'}</Text>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
                  <Text style={{ color: isPositive ? colors.primary : colors.danger, fontSize: 12, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>
                    {isPositive ? '+' : ''}{priceChange.toFixed(2)}%
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, marginLeft: 4, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>
                    {selectedTimeFilter === '1H' ? 'Past hour' : selectedTimeFilter === '4H' ? 'Past 6 hours' : 'Past 24 hours'}
                  </Text>
                </View>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <RefreshCw size={12} color={colors.textSecondary} strokeWidth={2} style={{ marginRight: 4 }} />
                  <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600', letterSpacing: -0.3 , fontFamily: 'SFProRounded-Semibold'}}>
                    {formatMarketCap(liveMarketCap ?? token.marketCap)}
                  </Text>
                </View>
                <Text style={{ color: colors.textSecondary, fontSize: 11, marginTop: 1, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>Market cap</Text>
              </View>
            </View>
          </View>

          {/* Chart */}
          <View style={{ paddingHorizontal: 4, marginVertical: 4, height: CHART_HEIGHT }}>
            {chartType === 'line' ? (
              <CustomLineChart data={lineChartData} isPositive={isPositive} primaryColor={colors.primary} dangerColor={colors.danger} />
            ) : (
              <CandlestickChart data={candleChartData} primaryColor={colors.primary} dangerColor={colors.danger} />
            )}
          </View>

          {/* Time Filters */}
          <View style={{ flexDirection: 'row', paddingHorizontal: 16, marginBottom: 16, alignItems: 'center', justifyContent: 'space-between' }}>
            {timeFilters.map((filter) => (
              <Pressable
                key={filter}
                onPress={() => { triggerHaptic(); setSelectedTimeFilter(filter); }}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: 6,
                  borderWidth: selectedTimeFilter === filter ? 1 : 0,
                  borderColor: colors.textTertiary,
                }}
                className="active:opacity-60"
              >
                <Text style={{
                  color: selectedTimeFilter === filter ? colors.text : colors.textSecondary,
                  fontWeight: '500',
                  fontSize: 13,
                  letterSpacing: -0.2,
                 fontFamily: 'SFProRounded-Semibold'}}>
                  {filter}
                </Text>
              </Pressable>
            ))}
            <Pressable
              onPress={() => { triggerHaptic(); setChartType(chartType === 'line' ? 'candle' : 'line'); }}
              style={{
                width: 32,
                height: 32,
                borderRadius: 6,
                backgroundColor: chartType === 'candle' ? colors.primary : 'transparent',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              className="active:opacity-60"
            >
              {/* Candlestick Icon */}
              <Svg width={20} height={20} viewBox="0 0 24 24">
                <Path
                  d="M9 4V8M9 16V20M9 8H6V16H9V8Z"
                  stroke={chartType === 'candle' ? colors.background : colors.primary}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
                <Path
                  d="M18 8V4M18 20V16M18 8H15V16H18V8Z"
                  stroke={chartType === 'candle' ? colors.background : colors.danger}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              </Svg>
            </Pressable>
          </View>

          {/* Your Position - PNL Section (only shown if user holds this token) */}
          {userHolding && (
            <Pressable
              style={{
                marginHorizontal: 16,
                marginBottom: 16,
                backgroundColor: colors.card,
                borderRadius: 16,
                padding: 16,
              }}
              className="active:opacity-80"
              onPress={() => {
                triggerHaptic();
                router.push({
                  pathname: '/buy',
                  params: { symbol: token?.symbol, name: token?.name, mint: id, image: token?.imageUrl || '' }
                });
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary, marginRight: 8 }} />
                <Text style={{ color: colors.primary, fontSize: 16, fontWeight: '600', letterSpacing: -0.3 , fontFamily: 'SFProRounded-Semibold'}}>
                  Your position
                </Text>
                <ChevronRight size={18} color={colors.primary} strokeWidth={2} style={{ marginLeft: 4 }} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                <View>
                  <Text style={{ color: colors.text, fontSize: 28, fontWeight: '700', letterSpacing: -0.5 , fontFamily: 'SFProRounded-Semibold'}}>
                    ${userHolding.usdValue?.toFixed(2) || '0.00'}
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 15, marginTop: 4, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>
                    {userHolding.balance?.toLocaleString(undefined, { maximumFractionDigits: 2 })} {token?.symbol || userHolding.symbol}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ color: colors.textSecondary, fontSize: 18, fontWeight: '600', letterSpacing: -0.3 , fontFamily: 'SFProRounded-Semibold'}}>
                    +$0
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
                    <View style={{
                      width: 0,
                      height: 0,
                      borderLeftWidth: 5,
                      borderRightWidth: 5,
                      borderTopWidth: 6,
                      borderLeftColor: 'transparent',
                      borderRightColor: 'transparent',
                      borderTopColor: colors.danger,
                      marginRight: 4,
                    }} />
                    <Text style={{ color: colors.textSecondary, fontSize: 15, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>
                      0.00%
                    </Text>
                  </View>
                </View>
              </View>
            </Pressable>
          )}

          {/* Tabs */}
          <View style={{ flexDirection: 'row', paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: '#2c2c2e' }}>
            <Pressable
              onPress={() => { triggerHaptic(); setSelectedTab('holders'); }}
              style={{
                flex: 1,
                paddingVertical: 12,
                borderBottomWidth: 2,
                borderBottomColor: selectedTab === 'holders' ? '#fff' : 'transparent',
                alignItems: 'center',
              }}
              className="active:opacity-60"
            >
              <Text style={{ color: selectedTab === 'holders' ? '#fff' : '#8e8e93', fontWeight: '600', fontSize: 15 , fontFamily: 'SFProRounded-Semibold'}}>
                Holders
              </Text>
            </Pressable>
            <Pressable
              onPress={() => { triggerHaptic(); setSelectedTab('about'); }}
              style={{
                flex: 1,
                paddingVertical: 12,
                borderBottomWidth: 2,
                borderBottomColor: selectedTab === 'about' ? '#fff' : 'transparent',
                alignItems: 'center',
              }}
              className="active:opacity-60"
            >
              <Text style={{ color: selectedTab === 'about' ? '#fff' : '#8e8e93', fontWeight: '600', fontSize: 15 , fontFamily: 'SFProRounded-Semibold'}}>
                About
              </Text>
            </Pressable>
          </View>

          {selectedTab === 'holders' && (
            <>
              {/* Holders List */}
              {tokenHolders.map((holder) => (
                <Pressable
                  key={holder.id}
                  onPress={() => {
                    triggerHaptic();
                    router.push({
                      pathname: '/holder/[id]',
                      params: {
                        id: holder.id,
                        name: holder.name,
                        avatar: holder.avatar,
                        value: holder.value,
                        followers: String(holder.followers),
                        age: holder.age,
                        holding: holder.holding,
                        percent: holder.percent,
                        bio: holder.bio,
                        positionCount: String(holder.positionCount),
                      },
                    });
                  }}
                  style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 }}
                  className="active:opacity-70"
                >
                  <Image
                    source={{ uri: holder.avatar }}
                    style={{ width: 44, height: 44, borderRadius: 22 }}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                    recyclingKey={holder.avatar}
                    transition={100}
                  />
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={{ color: '#fff', fontWeight: '600', fontSize: 16, letterSpacing: -0.3 , fontFamily: 'SFProRounded-Semibold'}}>{holder.name}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
                      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#8e8e93', marginRight: 6 }} />
                      <Text style={{ color: '#8e8e93', fontSize: 13 , fontFamily: 'SFProRounded-Semibold'}}>{holder.age} avg. hold</Text>
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ color: '#fff', fontWeight: '600', fontSize: 16, letterSpacing: -0.3 , fontFamily: 'SFProRounded-Semibold'}}>{holder.holding}</Text>
                    <Text style={{ color: '#34c759', fontSize: 13, marginTop: 2 , fontFamily: 'SFProRounded-Semibold'}}>{holder.percent}</Text>
                  </View>
                </Pressable>
              ))}
            </>
          )}

          {selectedTab === 'about' && (
            <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
              {/* Description */}
              <View style={{ marginBottom: 24 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <Text style={{ color: '#fff', fontSize: 18, fontWeight: '600' , fontFamily: 'SFProRounded-Bold'}}>Description</Text>
                  <Pressable
                    onPress={() => {
                      triggerHaptic();
                      Linking.openURL(`https://x.com/search?q=${encodeURIComponent(token.symbol)}`);
                    }}
                    className="active:opacity-60"
                  >
                    <Text style={{ color: '#3b82f6', fontSize: 14, fontWeight: '500' , fontFamily: 'SFProRounded-Semibold'}}>Search on X</Text>
                  </Pressable>
                </View>
                <Text style={{ color: '#8e8e93', fontSize: 14, lineHeight: 20 , fontFamily: 'SFProRounded-Semibold'}}>
                  {token.name} ({token.symbol}) is trading on {token.dexId} on the {token.chainId} blockchain.
                </Text>
                <View style={{ flexDirection: 'row', marginTop: 16 }}>
                  {/* Website Button */}
                  {token.websites && token.websites.length > 0 ? (
                    <Pressable
                      onPress={() => {
                        triggerHaptic();
                        const website = token.websites?.[0];
                        if (website?.url) {
                          Linking.openURL(website.url);
                        }
                      }}
                      style={{ flex: 1, backgroundColor: '#2c2c2e', borderRadius: 24, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginRight: 8 }}
                      className="active:opacity-70"
                    >
                      <Globe size={16} color="#fff" strokeWidth={1.5} />
                      <Text style={{ color: '#fff', fontSize: 14, fontWeight: '500', marginLeft: 8 , fontFamily: 'SFProRounded-Semibold'}}>Website</Text>
                    </Pressable>
                  ) : (
                    <View style={{ flex: 1, backgroundColor: '#18171c', borderRadius: 24, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginRight: 8, opacity: 0.5 }}>
                      <Globe size={16} color="#8e8e93" strokeWidth={1.5} />
                      <Text style={{ color: '#8e8e93', fontSize: 14, fontWeight: '500', marginLeft: 8 , fontFamily: 'SFProRounded-Semibold'}}>Website</Text>
                    </View>
                  )}
                  {/* X (Twitter) Button */}
                  {token.socials && token.socials.some((s: { type?: string }) => s.type === 'twitter') ? (
                    <Pressable
                      onPress={() => {
                        triggerHaptic();
                        const twitter = token.socials?.find((s: { type?: string }) => s.type === 'twitter');
                        if (twitter?.url) {
                          Linking.openURL(twitter.url);
                        }
                      }}
                      style={{ flex: 1, backgroundColor: '#2c2c2e', borderRadius: 24, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}
                      className="active:opacity-70"
                    >
                      {/* X Logo */}
                      <Svg width={16} height={16} viewBox="0 0 24 24">
                        <Path
                          d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"
                          fill="#fff"
                        />
                      </Svg>
                      <Text style={{ color: '#fff', fontSize: 14, fontWeight: '500', marginLeft: 8 , fontFamily: 'SFProRounded-Semibold'}}>X</Text>
                    </Pressable>
                  ) : (
                    <View style={{ flex: 1, backgroundColor: '#18171c', borderRadius: 24, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', opacity: 0.5 }}>
                      {/* X Logo disabled */}
                      <Svg width={16} height={16} viewBox="0 0 24 24">
                        <Path
                          d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"
                          fill="#8e8e93"
                        />
                      </Svg>
                      <Text style={{ color: '#8e8e93', fontSize: 14, fontWeight: '500', marginLeft: 8 , fontFamily: 'SFProRounded-Semibold'}}>X</Text>
                    </View>
                  )}
                </View>
              </View>

              {/* Transactions */}
              <View style={{ marginBottom: 24 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                  <Text style={{ color: '#fff', fontSize: 18, fontWeight: '600' , fontFamily: 'SFProRounded-Bold'}}>Transactions</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    {['1H', '6H', '24H'].map((f) => (
                      <Pressable
                        key={f}
                        onPress={() => { triggerHaptic(); setSelectedTimeFilter(f === '6H' ? '4H' : f); }}
                        style={{
                          borderWidth: (f === '1H' && selectedTimeFilter === '1H') || (f === '6H' && selectedTimeFilter === '4H') || (f === '24H' && selectedTimeFilter === '1D') ? 1 : 0,
                          borderColor: '#48484a',
                          borderRadius: 4,
                          paddingHorizontal: 8,
                          paddingVertical: 4,
                          marginLeft: 8,
                        }}
                      >
                        <Text style={{ color: '#8e8e93', fontSize: 13, fontWeight: '500' , fontFamily: 'SFProRounded-Semibold'}}>{f}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>

                {/* Buys vs Sells */}
                <View style={{ marginBottom: 16 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                    <Text style={{ color: '#34c759', fontSize: 15, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>{txns.buys} <Text style={{ color: '#8e8e93', fontWeight: '400' , fontFamily: 'SFProRounded-Semibold'}}>buys</Text></Text>
                    <Text style={{ color: '#ff453a', fontSize: 15, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>{txns.sells} <Text style={{ color: '#8e8e93', fontWeight: '400' , fontFamily: 'SFProRounded-Semibold'}}>sells</Text></Text>
                  </View>
                  <View style={{ flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden' }}>
                    <View style={{ flex: buyPercent, backgroundColor: '#34c759' }} />
                    <View style={{ flex: 100 - buyPercent, backgroundColor: '#ff453a' }} />
                  </View>
                </View>
              </View>

              {/* Stats */}
              <View style={{ marginBottom: 24 }}>
                <Text style={{ color: '#fff', fontSize: 18, fontWeight: '600', marginBottom: 16 , fontFamily: 'SFProRounded-Bold'}}>Stats</Text>

                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                  <Text style={{ color: '#8e8e93', fontSize: 15 , fontFamily: 'SFProRounded-Semibold'}}>Market cap</Text>
                  <Text style={{ color: '#fff', fontSize: 15, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>{formatMarketCap(liveMarketCap ?? token.marketCap)}</Text>
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                  <Text style={{ color: '#8e8e93', fontSize: 15 , fontFamily: 'SFProRounded-Semibold'}}>FDV</Text>
                  <Text style={{ color: '#fff', fontSize: 15, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>{formatMarketCap(token.fdv)}</Text>
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                  <Text style={{ color: '#8e8e93', fontSize: 15 , fontFamily: 'SFProRounded-Semibold'}}>24h volume</Text>
                  <Text style={{ color: '#fff', fontSize: 15, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>{formatVolume(token.volume.h24)}</Text>
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                  <Text style={{ color: '#8e8e93', fontSize: 15 , fontFamily: 'SFProRounded-Semibold'}}>Liquidity</Text>
                  <Text style={{ color: '#fff', fontSize: 15, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>{formatVolume(token.liquidity)}</Text>
                </View>
                {token.pairCreatedAt && (
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                    <Text style={{ color: '#8e8e93', fontSize: 15 , fontFamily: 'SFProRounded-Semibold'}}>Created</Text>
                    <Text style={{ color: '#fff', fontSize: 15, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>{formatTimeAgo(token.pairCreatedAt)}</Text>
                  </View>
                )}
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                  <Text style={{ color: '#8e8e93', fontSize: 15 , fontFamily: 'SFProRounded-Semibold'}}>DEX</Text>
                  <Text style={{ color: '#fff', fontSize: 15, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>{token.dexId}</Text>
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                  <Text style={{ color: '#8e8e93', fontSize: 15 , fontFamily: 'SFProRounded-Semibold'}}>Blockchain</Text>
                  <Text style={{ color: '#fff', fontSize: 15, fontWeight: '600', textTransform: 'capitalize' , fontFamily: 'SFProRounded-Semibold'}}>{token.chainId}</Text>
                </View>
                <Pressable onPress={handleCopyAddress} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }} className="active:opacity-60">
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={{ color: '#8e8e93', fontSize: 15 , fontFamily: 'SFProRounded-Semibold'}}>Contract address</Text>
                    <Copy size={14} color="#8e8e93" strokeWidth={1.5} style={{ marginLeft: 6 }} />
                  </View>
                  <Text style={{ color: '#fff', fontSize: 15, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>{truncateAddress(token.address)}</Text>
                </Pressable>
              </View>
            </View>
          )}
        </ScrollView>

        {/* Floating Bottom Section */}
        <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0 }}>
          <View style={{ backgroundColor: '#000', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 34 }}>
            <Pressable
              onPress={() => {
                triggerHaptic();
                router.push({
                  pathname: '/buy',
                  params: { symbol: token.symbol, name: token.name, mint: id, image: token.imageUrl || '' }
                });
              }}
              style={{ backgroundColor: '#fff', borderRadius: 14, paddingVertical: 16, alignItems: 'center' }}
              className="active:opacity-80"
            >
              <Text style={{ color: '#000', fontWeight: '600', fontSize: 17, letterSpacing: -0.4 , fontFamily: 'SFProRounded-Bold'}}>Buy</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}
