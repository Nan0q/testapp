import { View, Text, ScrollView, Pressable, TextInput, ActivityIndicator, Keyboard, Dimensions } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useState, useRef, useEffect, useCallback, useMemo, memo } from 'react';
import { Lightbulb, Search, ChevronLeft, Clock, Copy } from 'lucide-react-native';
import { router } from 'expo-router';
import { useTheme } from '@/lib/theme-store';
import { searchTokens, EnrichedToken, fetchTrendingTokens } from '@/lib/dexscreener';
import { getPFPFromSeed } from '@/lib/burst-pfps';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, withRepeat, Easing } from 'react-native-reanimated';
import {
  connectPumpPortal,
  disconnectPumpPortal,
  subscribe,
  subscribeToTrades,
  subscribeToNewTokens,
  subscribeToTokenTrades,
  getNewTokens,
  getAboutToGraduate,
  getGraduatedTokens,
  fetchLatestPumpFunTokens,
  fetchAboutToGraduateTokens,
  fetchGraduatedTokens,
  isConnected,
  TokenRecord,
  SOL_PRICE_USD,
  TradeData,
} from '@/lib/pumpportal';
import * as Clipboard from 'expo-clipboard';
import Svg, { Circle } from 'react-native-svg';

// Chain icons
const chainIcons: Record<string, any> = {
  solana: require('../../../assets/images/chain-solana.jpg'),
  ethereum: require('../../../assets/images/chain-eth.jpg'),
  base: require('../../../assets/images/chain-base.jpg'),
  bsc: require('../../../assets/images/chain-bnb.jpg'),
  pumpfun: require('../../../assets/images/pumpfun-logo.png'),
};

function ChainBadge({ chainId, borderColor }: { chainId: string; borderColor: string }) {
  const icon = chainIcons[chainId];
  if (!icon) return null;

  return (
    <View style={{
      position: 'absolute',
      bottom: -2,
      right: -2,
      width: 18,
      height: 18,
      borderRadius: 9,
      borderWidth: 2,
      borderColor: borderColor,
      overflow: 'hidden',
    }}>
      <Image source={icon} style={{ width: 14, height: 14 }} />
    </View>
  );
}

// Weekly top trades template - token icons will be filled from trending coins
const weeklyTopTradesTemplate = [
  { id: '1', name: 'remus', username: '@remus', avatar: getPFPFromSeed(50), earnings: '+$4,825.89' },
  { id: '2', name: 'BoldShark47', username: '@BoldShark47', avatar: getPFPFromSeed(51), earnings: '+$2,866.78' },
  { id: '3', name: 'wrld', username: '@wrld', avatar: getPFPFromSeed(52), earnings: '+$1,423.45' },
  { id: '4', name: 'SwiftEagle201', username: '@SwiftEagle201', avatar: getPFPFromSeed(53), earnings: '+$912.32' },
  { id: '5', name: 'Binkieee', username: '@binkieee', avatar: getPFPFromSeed(54), earnings: '+$3,234.56' },
];

// Get screen width for carousel animation
const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CARD_WIDTH = 150;
const CARD_MARGIN = 10;
const TOTAL_CARD_WIDTH = CARD_WIDTH + CARD_MARGIN;

// Real display names for the ~25% who set up their profile
const realNames = [
  'remus', 'wrld', 'asta', 'Binkieee', 'Greed', 'UltraUtility', 'hotlneblng', 'memelNC', 'OTONIZUKA',
  'CryptoKing', 'MoonBoy', 'GemFinder', 'ChartWizard', 'SolMaxi', 'DegenLord',
  'AlphaHunter', 'PumpMaster', 'WhaleKing', 'DiamondHands', 'YieldFarmer',
];

// Word parts for generating Xbox-style gamertag usernames
const adjectives = [
  'Cool', 'Swift', 'Silent', 'Lucky', 'Brave', 'Tiny', 'Wild', 'Chill', 'Fast', 'Sneaky',
  'Bold', 'Lazy', 'Sharp', 'Calm', 'Loud', 'Dark', 'Neon', 'Slick', 'Raw', 'Hype',
  'Mega', 'Ultra', 'Super', 'Epic', 'Lit', 'Dope', 'Prime', 'Rare', 'Vivid', 'Fuzzy',
];
const nouns = [
  'Frog', 'Wolf', 'Bear', 'Hawk', 'Fox', 'Shark', 'Tiger', 'Panda', 'Cobra', 'Eagle',
  'Ape', 'Lion', 'Moose', 'Goat', 'Whale', 'Viper', 'Raven', 'Lynx', 'Bison', 'Gecko',
  'Falcon', 'Otter', 'Rhino', 'Squid', 'Yeti', 'Drake', 'Mantis', 'Pixel', 'Bolt', 'Nova',
];

// Generate an Xbox-style random username from a seed
function generateRandomUsername(seed: number): string {
  let s = Math.abs(seed) || 1;
  s = (s * 16807 + 13) % 2147483647;
  const adj = adjectives[s % adjectives.length];
  s = (s * 16807 + 13) % 2147483647;
  const noun = nouns[s % nouns.length];
  s = (s * 16807 + 13) % 2147483647;
  const num = s % 999;
  return `${adj}${noun}${num}`;
}

// Real coin icons are fetched from DexScreener trending tokens at runtime

// Generate 100 traders for a time period with realistic random amounts
function generateTraders(baseEarnings: number, period: string, coinIcons: string[]) {
  const traders = [];
  for (let i = 1; i <= 100; i++) {
    // ~25% have a real profile with display name, ~75% are wallet addresses
    const profileSeed = (i * 11 + period.charCodeAt(0) * 3) % 100;
    const hasRealProfile = profileSeed < 25;

    // Generate wallet-style name for this trader
    const walletSeed = i * 9973 + period.charCodeAt(0) * 1237;
    const randomName = generateRandomUsername(walletSeed);

    let displayName: string;
    let handle: string;

    if (hasRealProfile) {
      const nameIdx = (i * 7 + period.charCodeAt(0)) % realNames.length;
      displayName = realNames[nameIdx];
      handle = displayName.toLowerCase().replace(/\s/g, '_');
    } else {
      // Wallet user - name is the wallet snippet, handle is the same
      displayName = randomName;
      handle = randomName;
    }

    // More varied earnings - random multiplier between 0.1 and 2.0
    const randomMultiplier = 0.1 + (((i * 13 + period.charCodeAt(0) * 7) % 190) / 100);
    const rankDecay = 1 - (i - 1) * 0.008;
    const earningsValue = baseEarnings * rankDecay * randomMultiplier;

    // Random token count - some have 0, some have many (0-12)
    const tokenCountSeed = (i * 17 + period.charCodeAt(0) * 3) % 100;
    const tokenCount = tokenCountSeed < 20 ? 0 : tokenCountSeed < 40 ? 1 : tokenCountSeed < 60 ? 2 : tokenCountSeed < 80 ? Math.floor(tokenCountSeed / 10) : Math.floor(tokenCountSeed / 8);

    // Random followers (50 - 50000)
    const followersSeed = (i * 31 + period.charCodeAt(0) * 11) % 1000;
    const followers = 50 + Math.floor(followersSeed * 50);

    // Random following (10 - 500)
    const followingSeed = (i * 23 + period.charCodeAt(0) * 5) % 100;
    const following = 10 + Math.floor(followingSeed * 5);

    // Pick coin icons based on seeded index - different per trader
    const numIcons = coinIcons.length || 1;
    const coinIndex1 = (i * 3 + period.charCodeAt(0)) % numIcons;
    const coinIndex2 = (i * 5 + period.charCodeAt(0) * 2) % numIcons;
    const coinIndex3 = (i * 7 + period.charCodeAt(0) * 3) % numIcons;

    traders.push({
      id: `${i}`,
      rank: i,
      name: displayName,
      username: `@${handle}`,
      avatar: getPFPFromSeed(i),
      earningsValue,
      earnings: `+$${earningsValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      isPositive: true,
      // Real coin images from trending tokens
      tokens: (tokenCount > 0 && coinIcons.length > 0) ? [
        coinIcons[coinIndex1],
        coinIcons[coinIndex2],
        coinIcons[coinIndex3],
      ].slice(0, Math.min(3, tokenCount)) : [],
      tokenCount,
      followers,
      following,
    });
  }
  // Sort by earnings descending so leaderboard goes from most to least
  traders.sort((a, b) => b.earningsValue - a.earningsValue);
  // Re-assign ranks after sorting
  traders.forEach((t, idx) => { t.rank = idx + 1; t.id = `${idx + 1}`; });
  return traders;
}

// Type for leaderboard item
type LeaderboardItemType = {
  id: string;
  rank: number;
  name: string;
  username: string;
  avatar: string;
  earningsValue: number;
  earnings: string;
  isPositive: boolean;
  tokens: string[];
  tokenCount: number;
  followers: number;
  following: number;
};

// Generate leaderboard data for different time periods (100 traders each)
// Lower base amounts for realistic trading
// Now generated inside the component with real coin icons

function RankBadge({ rank, textSecondaryColor, backgroundTertiaryColor }: { rank: number; textSecondaryColor: string; backgroundTertiaryColor: string }) {
  if (rank <= 3) {
    const medalIcons = {
      1: 'https://kvzwukjcvwcopmtqkiih.supabase.co/storage/v1/object/public/Burst%20Medals%20+%20Banner/Icon%201.png',
      2: 'https://kvzwukjcvwcopmtqkiih.supabase.co/storage/v1/object/public/Burst%20Medals%20+%20Banner/Icon%202.png',
      3: 'https://kvzwukjcvwcopmtqkiih.supabase.co/storage/v1/object/public/Burst%20Medals%20+%20Banner/Icon%203.png',
    };
    return (
      <Image
        source={{ uri: medalIcons[rank as 1 | 2 | 3] }}
        style={{
          width: 32,
          height: 32,
          borderRadius: 4,
        }}
      />
    );
  }
  return (
    <View style={{ width: 28, alignItems: 'center' }}>
      <Text style={{ color: textSecondaryColor, fontWeight: '600', fontSize: 15 , fontFamily: 'SFProRounded-Semibold'}}>{rank}.</Text>
    </View>
  );
}

function TokenStack({ tokens, count, borderColor, bgColor, textColor }: { tokens: string[]; count: number; borderColor: string; bgColor: string; textColor: string }) {
  // Don't show anything if no tokens
  if (tokens.length === 0 && count === 0) {
    return null;
  }

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {tokens.slice(0, 3).map((uri, index) => (
        <Image
          key={index}
          source={{ uri }}
          style={{
            width: 22,
            height: 22,
            borderRadius: 11,
            borderWidth: 1.5,
            borderColor: borderColor,
            marginLeft: index > 0 ? -8 : 0,
          }}
        />
      ))}
      {count > 3 && (
        <View style={{
          backgroundColor: bgColor,
          borderRadius: 10,
          paddingHorizontal: 6,
          paddingVertical: 2,
          marginLeft: 4,
        }}>
          <Text style={{ color: textColor, fontSize: 11, fontWeight: '500' , fontFamily: 'SFProRounded-Semibold'}}>{count - 3}+</Text>
        </View>
      )}
    </View>
  );
}

function LeaderboardItem({ item }: { item: LeaderboardItemType }) {
  const { colors } = useTheme();
  // Extract display name from trader name
  const displayName = item.name || item.username.replace('@', '');
  // Seeded age based on rank
  const ageMonths = 1 + ((parseInt(item.id) * 7) % 36);

  return (
    <Pressable
      onPress={() => router.push({
        pathname: '/holder/[id]',
        params: {
          id: `leaderboard_${item.id}`,
          name: displayName,
          avatar: item.avatar,
          value: item.earnings,
          followers: String(item.followers),
          age: `${ageMonths}mo`,
          holding: item.earnings,
          percent: '',
          bio: '',
          positionCount: String(item.tokenCount),
          coinIcons: item.tokens.join(','),
        },
      })}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 14,
        paddingHorizontal: 16,
      }}
      className="active:opacity-70"
    >
      <RankBadge rank={item.rank} textSecondaryColor={colors.textSecondary} backgroundTertiaryColor={colors.background} />
      <Image
        source={{ uri: item.avatar }}
        style={{ width: 48, height: 48, borderRadius: 24, marginLeft: 12 }}
      />
      <View style={{ flex: 1, marginLeft: 12 }}>
        {item.name ? (
          <>
            <Text style={{ color: colors.text, fontWeight: '600', fontSize: 16, letterSpacing: -0.3 , fontFamily: 'SFProRounded-Semibold'}}>{item.name}</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 14, marginTop: 1 , fontFamily: 'SFProRounded-Semibold'}}>{item.username}</Text>
          </>
        ) : (
          <Text style={{ color: colors.textSecondary, fontSize: 16, marginTop: 8 , fontFamily: 'SFProRounded-Semibold'}}>{item.username}</Text>
        )}
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={{
          color: item.isPositive ? colors.primary : colors.danger,
          fontWeight: '600',
          fontSize: 15,
          letterSpacing: -0.3,
         fontFamily: 'SFProRounded-Semibold'}}>
          {item.earnings}
        </Text>
        <View style={{ marginTop: 4 }}>
          <TokenStack tokens={item.tokens} count={item.tokenCount} borderColor={colors.background} bgColor={colors.backgroundTertiary} textColor={colors.textSecondary} />
        </View>
      </View>
    </Pressable>
  );
}

// Search result token item (for DexScreener search)
function SearchTokenItem({ token }: { token: EnrichedToken }) {
  const { colors } = useTheme();
  const isPositive = token.priceChange24h >= 0;

  const formatMC = (mc: number | undefined) => {
    if (!mc || mc <= 0) return '-';
    if (mc >= 1e9) {
      const v = mc / 1e9;
      return `$${v >= 10 ? v.toFixed(1) : v.toFixed(2)}B`;
    }
    if (mc >= 1e6) {
      const v = mc / 1e6;
      return `$${v >= 10 ? v.toFixed(1) : v.toFixed(2)}M`;
    }
    if (mc >= 1e3) {
      const v = mc / 1e3;
      return `$${v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(1)}K`;
    }
    return `$${mc.toFixed(0)}`;
  };

  return (
    <Pressable
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        paddingHorizontal: 16,
      }}
      onPress={() => router.push(`/token/${token.id}`)}
      className="active:opacity-60"
    >
      <View style={{ position: 'relative' }}>
        {token.icon ? (
          <Image
            source={{ uri: token.icon }}
            style={{ width: 44, height: 44, borderRadius: 22 }}
          />
        ) : (
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: colors.textSecondary, fontWeight: '600', fontSize: 15 , fontFamily: 'SFProRounded-Semibold'}}>{token.symbol.slice(0, 2)}</Text>
          </View>
        )}
        <ChainBadge chainId={token.chainId} borderColor={colors.background} />
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={{ color: colors.text, fontWeight: '600', fontSize: 17, letterSpacing: -0.4 , fontFamily: 'SFProRounded-Semibold'}} numberOfLines={1}>{token.name}</Text>
        <Text style={{ color: colors.textSecondary, fontSize: 15, marginTop: 2, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>{token.symbol}</Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={{ color: colors.text, fontWeight: '600', fontSize: 17, letterSpacing: -0.4 , fontFamily: 'SFProRounded-Semibold'}}>
          {formatMC(token.marketCap)}
        </Text>
        <Text style={{
          color: isPositive ? colors.primary : colors.danger,
          fontSize: 14,
          marginTop: 2,
          letterSpacing: -0.2,
         fontFamily: 'SFProRounded-Semibold'}}>
          {isPositive ? '+' : ''}{token.priceChange24h.toFixed(2)}%
        </Text>
      </View>
    </Pressable>
  );
}

// Circular progress ring component
function CircularProgress({ progress, size, strokeWidth, color, bgColor }: {
  progress: number;
  size: number;
  strokeWidth: number;
  color: string;
  bgColor: string;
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
        stroke={bgColor}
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

// Pump.fun token item with circular progress bar around image
const PumpTokenItem = memo(function PumpTokenItem({ token, liveMarketCapUsd }: { token: TokenRecord; liveMarketCapUsd?: number }) {
  const { colors } = useTheme();
  const formatTime = (timestamp: number) => {
    const diff = Date.now() - timestamp;
    const seconds = Math.floor(diff / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);

    if (hours > 0) return `${hours}h ago`;
    if (minutes > 0) return `${minutes}m ago`;
    return `${seconds}s ago`;
  };

  const formatMC = (usdAmount?: number) => {
    if (!usdAmount) return '-';
    if (usdAmount >= 1e6) {
      const v = usdAmount / 1e6;
      return `$${v >= 10 ? v.toFixed(1) : v.toFixed(2)}M`;
    }
    if (usdAmount >= 1e3) {
      const v = usdAmount / 1e3;
      return `$${v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(1)}K`;
    }
    return `$${usdAmount.toFixed(0)}`;
  };

  const formatVolume = (usdAmount?: number) => {
    if (!usdAmount || usdAmount === 0) return '-';
    if (usdAmount >= 1e6) return `$${(usdAmount / 1e6).toFixed(1)}M`;
    if (usdAmount >= 1e3) return `$${(usdAmount / 1e3).toFixed(1)}K`;
    return `$${usdAmount.toFixed(0)}`;
  };

  // Use live market cap if available, otherwise fall back to token data
  const displayMarketCapUsd = liveMarketCapUsd ?? token.marketCapUsd ?? ((token.marketCapSol || 0) * SOL_PRICE_USD);
  // Progress: graduates at $36K
  const progress = token.progress ?? Math.min(100, (displayMarketCapUsd / 36000) * 100);
  const progressColor = '#5FCB87'; // User specified color

  const imageSize = 44;
  const ringSize = 54; // Slightly larger than image for the ring
  const strokeWidth = 3;

  return (
    <Pressable
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        paddingHorizontal: 16,
      }}
      onPress={() => router.push(`/token/${token.mint}`)}
      className="active:opacity-60"
    >
      {/* Image with circular progress ring */}
      <View style={{ width: ringSize, height: ringSize, alignItems: 'center', justifyContent: 'center' }}>
        <CircularProgress
          progress={progress}
          size={ringSize}
          strokeWidth={strokeWidth}
          color={progressColor}
          bgColor={colors.backgroundTertiary}
        />
        <View style={{ position: 'absolute' }}>
          {token.image ? (
            <Image
              source={{ uri: token.image }}
              style={{ width: imageSize, height: imageSize, borderRadius: imageSize / 2 }}
            />
          ) : (
            <View style={{ width: imageSize, height: imageSize, borderRadius: imageSize / 2, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: colors.textSecondary, fontWeight: '600', fontSize: 15 , fontFamily: 'SFProRounded-Semibold'}}>{token.symbol?.slice(0, 2) || '??'}</Text>
            </View>
          )}
        </View>
        {/* Pump.fun logo badge */}
        <View style={{ position: 'absolute', bottom: 0, right: 0 }}>
          <ChainBadge chainId="pumpfun" borderColor={colors.background} />
        </View>
      </View>

      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={{ color: colors.text, fontWeight: '600', fontSize: 17, letterSpacing: -0.4 , fontFamily: 'SFProRounded-Semibold'}} numberOfLines={1}>{token.name}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
          <Text style={{ color: colors.textSecondary, fontSize: 13, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>{token.symbol}</Text>
          <Text style={{ color: colors.textTertiary, marginHorizontal: 6 , fontFamily: 'SFProRounded-Semibold'}}>•</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 13 , fontFamily: 'SFProRounded-Semibold'}}>{formatTime(token.createdAt)}</Text>
        </View>
        {/* Progress percentage */}
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
          <Text style={{ color: progressColor, fontSize: 13, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>
            {progress.toFixed(0)}% bonded
          </Text>
          {token.status === 'graduated' && (
            <View style={{ backgroundColor: colors.primary, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, marginLeft: 8 }}>
              <Text style={{ color: colors.background, fontSize: 10, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>GRADUATED</Text>
            </View>
          )}
          {token.status === 'near_graduation' && (
            <View style={{ backgroundColor: colors.warning, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, marginLeft: 8 }}>
              <Text style={{ color: colors.background, fontSize: 10, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>GRADUATING</Text>
            </View>
          )}
        </View>
      </View>

      <View style={{ alignItems: 'flex-end', marginLeft: 8 }}>
        <Text style={{ color: colors.text, fontWeight: '600', fontSize: 15, letterSpacing: -0.3 , fontFamily: 'SFProRounded-Semibold'}}>
          {formatMC(displayMarketCapUsd)}
        </Text>
        <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 2 , fontFamily: 'SFProRounded-Semibold'}}>
          Vol {formatVolume(token.volume)}
        </Text>
      </View>
    </Pressable>
  );
});

// Animated Carousel for Weekly Top Trades
function WeeklyTopTradesCarousel({ colors, trendingCoinIcons }: { colors: ReturnType<typeof useTheme>['colors']; trendingCoinIcons: string[] }) {
  // Build weekly trades with real coin icons
  const weeklyTopTrades = weeklyTopTradesTemplate.map((t, idx) => ({
    ...t,
    tokenIcon: trendingCoinIcons[idx % trendingCoinIcons.length] || '',
  }));

  // Duplicate the trades array for seamless loop
  const duplicatedTrades = [...weeklyTopTrades, ...weeklyTopTrades];
  const totalWidth = weeklyTopTrades.length * TOTAL_CARD_WIDTH;

  const translateX = useSharedValue(0);

  useEffect(() => {
    // Animate from right to left continuously
    translateX.value = withRepeat(
      withTiming(-totalWidth, {
        duration: 20000, // 20 seconds for one full cycle - slower for better UX
        easing: Easing.linear,
      }),
      -1, // Infinite repeat
      false // Don't reverse
    );
  }, []);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  return (
    <View style={{ overflow: 'hidden' }}>
      <Animated.View style={[{ flexDirection: 'row', paddingLeft: 16 }, animatedStyle]}>
        {duplicatedTrades.map((trade, index) => (
          <Pressable
            key={`${trade.id}-${index}`}
            onPress={() => router.push({
              pathname: '/holder/[id]',
              params: {
                id: `weekly_${trade.id}`,
                name: trade.name,
                avatar: trade.avatar,
                value: trade.earnings,
                followers: String(Math.floor(parseInt(trade.id) * 1234 % 5000) + 100),
                age: `${(parseInt(trade.id) * 3 % 24) + 1}mo`,
                holding: trade.earnings,
                percent: '',
                bio: '',
                positionCount: String((parseInt(trade.id) * 2 % 6) + 1),
                coinIcons: trade.tokenIcon || '',
              },
            })}
            style={{
              borderRadius: 12,
              marginRight: CARD_MARGIN,
              width: CARD_WIDTH,
              borderWidth: 1,
              borderColor: colors.backgroundTertiary,
              overflow: 'hidden',
            }}
            className="active:opacity-70"
          >
            {/* Top section - darker */}
            <View style={{ backgroundColor: colors.card, padding: 12, paddingBottom: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Image
                  source={{ uri: trade.avatar }}
                  style={{ width: 28, height: 28, borderRadius: 14 }}
                />
                <Text style={{ color: colors.text, fontSize: 13, fontWeight: '500', marginLeft: 8, letterSpacing: -0.3 , fontFamily: 'SFProRounded-Semibold'}} numberOfLines={1}>{trade.name}</Text>
              </View>
            </View>
            {/* Divider line */}
            <View style={{ height: 1, backgroundColor: colors.backgroundTertiary }} />
            {/* Bottom section - black background with grey border */}
            <View style={{ backgroundColor: '#000000', padding: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Image
                  source={{ uri: trade.tokenIcon }}
                  style={{ width: 24, height: 24, borderRadius: 12 }}
                />
                <Text style={{ color: colors.primary, fontSize: 14, fontWeight: '600', marginLeft: 8, letterSpacing: -0.3 , fontFamily: 'SFProRounded-Semibold'}}>{trade.earnings}</Text>
              </View>
            </View>
          </Pressable>
        ))}
      </Animated.View>
    </View>
  );
}

export default function SearchScreen() {
  const { colors } = useTheme();
  const [activeTab, setActiveTab] = useState<'tokens' | 'leaderboard'>('leaderboard');
  const [timeFilter, setTimeFilter] = useState<'24h' | '7d' | '30d' | 'All'>('7d');
  const [tokenFilter, setTokenFilter] = useState<'New' | 'About to Graduate' | 'Graduated'>('New');

  // PumpPortal state
  const [pumpTokens, setPumpTokens] = useState<TokenRecord[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  // Live market cap updates from WebSocket
  const [liveMarketCaps, setLiveMarketCaps] = useState<Record<string, number>>({});

  // Trending coin icons from DexScreener
  const [trendingCoinIcons, setTrendingCoinIcons] = useState<string[]>([]);

  // Generate leaderboard data using real coin icons
  const leaderboardData = useMemo<Record<'24h' | '7d' | '30d' | 'All', LeaderboardItemType[]>>(() => ({
    '24h': generateTraders(1500, '24h', trendingCoinIcons),
    '7d': generateTraders(8000, '7d', trendingCoinIcons),
    '30d': generateTraders(25000, '30d', trendingCoinIcons),
    'All': generateTraders(75000, 'all', trendingCoinIcons),
  }), [trendingCoinIcons]);

  // Search state
  const [isSearchMode, setIsSearchMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchTab, setSearchTab] = useState<'coins' | 'accounts'>('coins');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<EnrichedToken[]>([]);
  const searchInputRef = useRef<TextInput>(null);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Fetch tokens from API based on filter
  const fetchTokensFromAPI = useCallback(async () => {
    setIsLoading(true);
    try {
      let tokens: TokenRecord[] = [];
      switch (tokenFilter) {
        case 'New':
          tokens = await fetchLatestPumpFunTokens(50);
          break;
        case 'About to Graduate':
          tokens = await fetchAboutToGraduateTokens(50);
          break;
        case 'Graduated':
          tokens = await fetchGraduatedTokens(50);
          break;
      }
      setPumpTokens(tokens);

      // Subscribe to trades for these tokens
      if (tokens.length > 0) {
        const mints = tokens.map(t => t.mint);
        subscribeToTokenTrades(mints);
      }
    } catch (e) {
      console.log('[Search] Failed to fetch tokens:', e);
      // Fall back to in-memory data
      updateTokenList();
    } finally {
      setIsLoading(false);
    }
  }, [tokenFilter]);

  // Connect to PumpPortal on mount and fetch initial tokens
  useEffect(() => {
    connectPumpPortal();

    // Fetch tokens from API
    fetchTokensFromAPI();

    // Fetch trending coin icons from DexScreener
    fetchTrendingTokens(0, 30).then(({ tokens }) => {
      const icons = tokens.map(t => t.icon).filter(Boolean);
      if (icons.length > 0) {
        setTrendingCoinIcons(icons);
      }
    }).catch(() => {});

    // Subscribe to updates
    const unsubscribe = subscribe(() => {
      setWsConnected(isConnected());
      // Update tokens based on filter from in-memory store
      updateTokenList();
    });

    // Subscribe to new token events
    const unsubNewTokens = subscribeToNewTokens((token) => {
      if (tokenFilter === 'New') {
        setPumpTokens(prev => {
          // Add new token to the beginning, remove duplicates
          const filtered = prev.filter(t => t.mint !== token.mint);
          return [token, ...filtered].slice(0, 50);
        });
        // Subscribe to trades for this new token
        subscribeToTokenTrades([token.mint]);
      }
    });

    // Subscribe to trade updates for live market cap
    const unsubTrades = subscribeToTrades((trade: TradeData) => {
      if (trade.marketCapSol > 0) {
        const marketCapUsd = trade.marketCapSol * SOL_PRICE_USD;
        setLiveMarketCaps(prev => ({
          ...prev,
          [trade.mint]: marketCapUsd,
        }));
      }
    });

    // Check connection status periodically
    const connectionCheck = setInterval(() => {
      setWsConnected(isConnected());
    }, 1000);

    return () => {
      unsubscribe();
      unsubNewTokens();
      unsubTrades();
      clearInterval(connectionCheck);
      // Don't disconnect - keep connection alive for the app
    };
  }, []);

  // Refetch tokens when filter changes
  useEffect(() => {
    fetchTokensFromAPI();
  }, [tokenFilter, fetchTokensFromAPI]);

  const updateTokenList = useCallback(() => {
    switch (tokenFilter) {
      case 'New':
        setPumpTokens(getNewTokens());
        break;
      case 'About to Graduate':
        setPumpTokens(getAboutToGraduate());
        break;
      case 'Graduated':
        setPumpTokens(getGraduatedTokens());
        break;
    }
  }, [tokenFilter]);

  const handleSearchFocus = () => {
    setIsSearchMode(true);
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 100);
  };

  const handleSearchBack = () => {
    setIsSearchMode(false);
    setSearchQuery('');
    setSearchResults([]);
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    Keyboard.dismiss();
  };

  const handlePasteFromClipboard = async () => {
    const text = await Clipboard.getStringAsync();
    if (text) {
      setSearchQuery(text);
      performSearch(text);
    }
  };

  const performSearch = async (query: string) => {
    if (!query.trim() || query.trim().length < 2) {
      setSearchResults([]);
      return;
    }

    setIsSearching(true);
    try {
      const results = await searchTokens(query);
      setSearchResults(results);
    } catch (error) {
      console.log('Search error:', error);
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  const handleSearchChange = (text: string) => {
    setSearchQuery(text);

    // Clear previous timeout
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    // Debounce search - wait 300ms after user stops typing
    if (text.trim().length >= 2) {
      searchTimeoutRef.current = setTimeout(() => {
        performSearch(text);
      }, 300);
    } else {
      setSearchResults([]);
    }
  };

  // Search Mode UI
  if (isSearchMode) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <SafeAreaView className="flex-1" edges={['top']}>
          {/* Search Header */}
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 12 }}>
            <Pressable
              onPress={handleSearchBack}
              style={{ padding: 8 }}
              className="active:opacity-60"
            >
              <ChevronLeft size={28} color={colors.text} strokeWidth={2} />
            </Pressable>
            <View style={{
              flex: 1,
              backgroundColor: colors.backgroundTertiary,
              borderRadius: 24,
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 14,
              paddingVertical: 10,
              marginLeft: 8,
            }}>
              <Search size={18} color={colors.textSecondary} strokeWidth={2} />
              <TextInput
                ref={searchInputRef}
                style={{ flex: 1, color: colors.text, fontSize: 17, marginLeft: 10 , fontFamily: 'SFProRounded-Semibold'}}
                placeholder="Search for a coin"
                placeholderTextColor={colors.textSecondary}
                value={searchQuery}
                onChangeText={handleSearchChange}
                returnKeyType="search"
                autoFocus
              />
              <Pressable onPress={handlePasteFromClipboard} className="active:opacity-60">
                <Copy size={20} color={colors.textSecondary} strokeWidth={2} />
              </Pressable>
            </View>
          </View>

          {/* Coins/Accounts Tabs */}
          <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.card }}>
            <Pressable
              onPress={() => setSearchTab('coins')}
              style={{
                flex: 1,
                paddingVertical: 12,
                borderBottomWidth: 2,
                borderBottomColor: searchTab === 'coins' ? colors.primary : 'transparent',
                alignItems: 'center',
              }}
              className="active:opacity-60"
            >
              <Text style={{
                color: searchTab === 'coins' ? colors.text : colors.textSecondary,
                fontSize: 16,
                fontWeight: '500',
                letterSpacing: -0.3,
               fontFamily: 'SFProRounded-Semibold'}}>
                Coins
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setSearchTab('accounts')}
              style={{
                flex: 1,
                paddingVertical: 12,
                borderBottomWidth: 2,
                borderBottomColor: searchTab === 'accounts' ? colors.primary : 'transparent',
                alignItems: 'center',
              }}
              className="active:opacity-60"
            >
              <Text style={{
                color: searchTab === 'accounts' ? colors.text : colors.textSecondary,
                fontSize: 16,
                fontWeight: '500',
                letterSpacing: -0.3,
               fontFamily: 'SFProRounded-Semibold'}}>
                Accounts
              </Text>
            </Pressable>
          </View>

          {/* Search Results */}
          <ScrollView className="flex-1" showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {searchTab === 'coins' ? (
              <>
                {/* Recent Section Header - show when no query */}
                {searchQuery.trim().length < 2 && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 }}>
                    <Clock size={18} color={colors.text} strokeWidth={2} />
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600', marginLeft: 8 , fontFamily: 'SFProRounded-Semibold'}}>Recent</Text>
                  </View>
                )}

                {isSearching ? (
                  <View style={{ paddingVertical: 60, alignItems: 'center' }}>
                    <ActivityIndicator size="large" color="#ffffff" />
                    <Text style={{ color: colors.textSecondary, fontSize: 15, marginTop: 16 , fontFamily: 'SFProRounded-Semibold'}}>Searching...</Text>
                  </View>
                ) : searchQuery.trim().length >= 2 && searchResults.length === 0 ? (
                  <View style={{ paddingVertical: 60, alignItems: 'center' }}>
                    <Text style={{ color: colors.textSecondary, fontSize: 16 , fontFamily: 'SFProRounded-Semibold'}}>No coins found</Text>
                  </View>
                ) : searchResults.length > 0 ? (
                  searchResults.map((token) => (
                    <SearchTokenItem key={token.id} token={token} />
                  ))
                ) : null}
              </>
            ) : (
              <View style={{ paddingVertical: 60, alignItems: 'center' }}>
                <Text style={{ color: colors.textSecondary, fontSize: 16 , fontFamily: 'SFProRounded-Semibold'}}>Account search coming soon</Text>
              </View>
            )}
            <View className="h-24" />
          </ScrollView>
        </SafeAreaView>
      </View>
    );
  }

  // Normal Mode UI
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaView className="flex-1" edges={['top']}>
        {/* Tabs */}
        <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.card }}>
          <Pressable
            onPress={() => setActiveTab('tokens')}
            style={{
              flex: 1,
              paddingVertical: 12,
              borderBottomWidth: 2,
              borderBottomColor: activeTab === 'tokens' ? '#fff' : 'transparent',
              alignItems: 'center',
            }}
            className="active:opacity-60"
          >
            <Text style={{
              color: activeTab === 'tokens' ? colors.text : colors.textSecondary,
              fontSize: 16,
              fontWeight: '500',
              letterSpacing: -0.3,
             fontFamily: 'SFProRounded-Semibold'}}>
              Tokens
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setActiveTab('leaderboard')}
            style={{
              flex: 1,
              paddingVertical: 12,
              borderBottomWidth: 2,
              borderBottomColor: activeTab === 'leaderboard' ? '#fff' : 'transparent',
              alignItems: 'center',
            }}
            className="active:opacity-60"
          >
            <Text style={{
              color: activeTab === 'leaderboard' ? colors.text : colors.textSecondary,
              fontSize: 16,
              fontWeight: '500',
              letterSpacing: -0.3,
             fontFamily: 'SFProRounded-Semibold'}}>
              Leaderboard
            </Text>
          </Pressable>
        </View>

        {activeTab === 'tokens' ? (
          <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
            {/* Search Bar - tappable to enter search mode */}
            <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
              <Pressable
                onPress={handleSearchFocus}
                style={{
                  backgroundColor: colors.card,
                  borderRadius: 20,
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                }}
                className="active:opacity-80"
              >
                <Search size={18} color={colors.textSecondary} strokeWidth={2} />
                <Text style={{ flex: 1, color: colors.textSecondary, fontSize: 17, marginLeft: 10 , fontFamily: 'SFProRounded-Semibold'}}>Search...</Text>
              </Pressable>
            </View>

            {/* Filter Tabs: New, About to Graduate, Graduated */}
            <View style={{ flexDirection: 'row', paddingHorizontal: 16, marginTop: 16, marginBottom: 8 }}>
              {(['New', 'About to Graduate', 'Graduated'] as const).map((filter) => (
                <Pressable
                  key={filter}
                  onPress={() => setTokenFilter(filter)}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 8,
                    borderRadius: 20,
                    backgroundColor: tokenFilter === filter ? colors.primary : colors.backgroundTertiary,
                    marginRight: 8,
                  }}
                  className="active:opacity-60"
                >
                  <Text style={{
                    color: tokenFilter === filter ? colors.background : colors.text,
                    fontSize: 13,
                    fontWeight: '500',
                   fontFamily: 'SFProRounded-Semibold'}}>
                    {filter}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* Token list */}
            <View style={{ marginTop: 8 }}>
              {isLoading ? (
                <View style={{ paddingVertical: 40, alignItems: 'center' }}>
                  <ActivityIndicator size="large" color="#ffffff" />
                  <Text style={{ color: colors.textSecondary, fontSize: 15, marginTop: 16 , fontFamily: 'SFProRounded-Semibold'}}>Loading tokens...</Text>
                </View>
              ) : pumpTokens.length === 0 ? (
                <View style={{ paddingVertical: 40, alignItems: 'center' }}>
                  <Text style={{ color: colors.textSecondary, fontSize: 16 , fontFamily: 'SFProRounded-Semibold'}}>
                    {tokenFilter === 'New' ? 'Waiting for new tokens...' :
                     tokenFilter === 'About to Graduate' ? 'No tokens about to graduate' :
                     'No graduated tokens yet'}
                  </Text>
                  <Text style={{ color: colors.textTertiary, fontSize: 14, marginTop: 8 , fontFamily: 'SFProRounded-Semibold'}}>
                    New tokens will appear in real-time
                  </Text>
                </View>
              ) : (
                pumpTokens.map((token) => (
                  <PumpTokenItem
                    key={token.mint}
                    token={token}
                    liveMarketCapUsd={liveMarketCaps[token.mint]}
                  />
                ))
              )}
            </View>

            <View className="h-24" />
          </ScrollView>
        ) : (
          <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
            {/* Weekly Top Trades - Animated Carousel */}
            <View style={{ marginTop: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, marginBottom: 12 }}>
                <Lightbulb size={20} color={colors.textSecondary} strokeWidth={1.5} />
                <Text style={{ color: colors.text, fontSize: 18, fontWeight: '600', marginLeft: 8, letterSpacing: -0.4 , fontFamily: 'SFProRounded-Semibold'}}>Weekly Top Trades</Text>
              </View>
              <WeeklyTopTradesCarousel colors={colors} trendingCoinIcons={trendingCoinIcons} />
            </View>

            {/* Top Traders Header */}
            <View style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: 16,
              marginTop: 24,
              marginBottom: 8,
            }}>
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 18, letterSpacing: -0.4 , fontFamily: 'SFProRounded-Semibold'}}>Top traders</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {(['24h', '7d', '30d', 'All'] as const).map((filter) => (
                  <Pressable
                    key={filter}
                    onPress={() => setTimeFilter(filter)}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 4,
                      borderRadius: 4,
                      borderWidth: timeFilter === filter ? 1 : 0,
                      borderColor: colors.textTertiary,
                      marginLeft: 4,
                    }}
                    className="active:opacity-60"
                  >
                    <Text style={{
                      color: timeFilter === filter ? colors.text : colors.textSecondary,
                      fontSize: 13,
                      fontWeight: '500',
                     fontFamily: 'SFProRounded-Semibold'}}>
                      {filter}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            {/* Leaderboard List */}
            <View>
              {leaderboardData[timeFilter].map((item) => (
                <LeaderboardItem key={item.id} item={item} />
              ))}
            </View>

            <View className="h-24" />
          </ScrollView>
        )}
      </SafeAreaView>
    </View>
  );
}
