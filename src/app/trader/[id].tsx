import { View, Text, ScrollView, Pressable } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, router } from 'expo-router';
import { ChevronLeft, Share2, Copy, ExternalLink } from 'lucide-react-native';
import { useTheme } from '@/lib/theme-store';
import { getPFPFromSeed } from '@/lib/burst-pfps';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useMemo } from 'react';

// Generate a seeded random number based on string
function seededRandom(seed: string, salt: number = 0): number {
  let hash = salt;
  for (let i = 0; i < seed.length; i++) {
    const char = seed.charCodeAt(i);
    hash = ((hash << 5) - hash) + char + (i * 17);
    hash = hash & hash;
  }
  // Mix the bits more thoroughly
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return Math.abs(hash);
}

// Generate random followers/following based on trader ID
function generateRandomStats(traderId: string) {
  // Use different salts for different stats to ensure variety
  const followersSeed = seededRandom(traderId, 12345);
  const followingSeed = seededRandom(traderId, 67890);

  // Followers: random between 500 and 50000
  const followers = 500 + (followersSeed % 49500);
  // Following: random between 10 and 500
  const following = 10 + (followingSeed % 490);

  return { followers, following };
}

// Generate random trader data based on trader ID
function generateTraderData(traderId: string) {
  const seed1 = seededRandom(traderId, 11111);
  const seed2 = seededRandom(traderId, 22222);
  const seed3 = seededRandom(traderId, 33333);
  const seed4 = seededRandom(traderId, 44444);
  const seed5 = seededRandom(traderId, 55555);

  // Extract username from trader ID (e.g., "trader_speedrunner_24h1" -> "speedrunner")
  const usernameMatch = traderId.match(/trader_(.+?)(?:_\d|$)/);
  const baseUsername = usernameMatch ? usernameMatch[1] : traderId.replace('trader_', '');

  // Generate name (70% chance to have a display name)
  const hasDisplayName = seed1 % 10 < 7;
  const displayName = hasDisplayName ? baseUsername.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') : '';

  // Generate earnings based on seed (between $10K and $500K)
  const baseEarnings = 10000 + (seed2 % 490000);
  const totalPnL = `+$${baseEarnings.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  // Win rate between 55% and 85%
  const winRate = `${55 + (seed3 % 30)}%`;

  // Trades between 100 and 3000
  const trades = 100 + (seed4 % 2900);

  // Best trade between 5K and 100K
  const bestTradeAmount = 5000 + (seed5 % 95000);
  const bestTrade = `+$${bestTradeAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  // Avatar - use seeded index
  const avatarIndex = (seed1 % 70) + 1;
  const avatar = getPFPFromSeed(seed1);

  // Generate random bios
  const bios = [
    'Full-time degen. Early to everything.',
    'On-chain analyst. Data driven.',
    'Swing trader. Patience pays.',
    'Trading since 2017. Never selling.',
    'Yield farming expert. DeFi maximalist.',
    'Memecoin hunter. High risk, high reward.',
    'Diamond hands only.',
    'Buy the dip, sell the rip.',
    'WAGMI believer.',
    'Building generational wealth.',
    'Crypto native since day one.',
    'NFT enthusiast turned trader.',
    'Technical analysis specialist.',
    'Fundamentals > Hype.',
    'In it for the tech.',
  ];
  const bio = bios[seed2 % bios.length];

  // Generate recent trades
  const tokens = ['SOL', 'ETH', 'BTC', 'PEPE', 'WIF', 'BONK', 'DOGE', 'SHIB', 'UNI', 'AAVE', 'LINK', 'ARB', 'OP', 'MATIC'];
  const numTrades = 1 + (seed3 % 4);
  const recentTrades = [];

  for (let i = 0; i < numTrades; i++) {
    const tradeSeed = seededRandom(traderId, 100000 + i);
    const token = tokens[tradeSeed % tokens.length];
    const action = tradeSeed % 2 === 0 ? 'buy' : 'sell';
    const amount = 1000 + (tradeSeed % 99000);
    const pnl = 100 + (tradeSeed % 20000);
    const hours = 1 + (tradeSeed % 48);

    recentTrades.push({
      id: `${i + 1}`,
      token,
      tokenIcon: `https://i.pravatar.cc/40?img=${(tradeSeed % 70) + 1}`,
      action: action as 'buy' | 'sell',
      amount: `$${amount.toLocaleString()}`,
      pnl: `+$${pnl.toLocaleString()}`,
      time: hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`,
    });
  }

  return {
    username: baseUsername,
    name: displayName,
    avatar,
    bio,
    followers: 0,
    following: 0,
    totalPnL,
    winRate,
    trades,
    bestTrade,
    recentTrades,
  };
}

// Mock trader data - in a real app this would come from an API
const tradersData: Record<string, {
  username: string;
  name: string;
  avatar: string;
  bio: string;
  followers: number;
  following: number;
  totalPnL: string;
  winRate: string;
  trades: number;
  bestTrade: string;
  recentTrades: Array<{
    id: string;
    token: string;
    tokenIcon: string;
    action: 'buy' | 'sell';
    amount: string;
    pnl: string;
    time: string;
  }>;
}> = {
  trader_change: {
    username: 'change',
    name: 'Change',
    avatar: getPFPFromSeed(50),
    bio: 'Full-time degen. Early to everything.',
    followers: 12453,
    following: 234,
    totalPnL: '+$624,825.89',
    winRate: '78%',
    trades: 1245,
    bestTrade: '+$89,234.12',
    recentTrades: [
      { id: '1', token: 'PEPE', tokenIcon: 'https://i.pravatar.cc/40?img=60', action: 'sell', amount: '$45,000', pnl: '+$12,340', time: '2h ago' },
      { id: '2', token: 'WIF', tokenIcon: 'https://i.pravatar.cc/40?img=61', action: 'buy', amount: '$23,500', pnl: '+$8,920', time: '5h ago' },
      { id: '3', token: 'BONK', tokenIcon: 'https://i.pravatar.cc/40?img=62', action: 'sell', amount: '$67,800', pnl: '+$21,450', time: '1d ago' },
    ],
  },
  trader_atom: {
    username: 'atom_xyz',
    name: 'Atom',
    avatar: getPFPFromSeed(51),
    bio: 'On-chain analyst. Data driven.',
    followers: 8921,
    following: 156,
    totalPnL: '+$542,866.78',
    winRate: '72%',
    trades: 987,
    bestTrade: '+$67,543.21',
    recentTrades: [
      { id: '1', token: 'DOGE', tokenIcon: 'https://i.pravatar.cc/40?img=63', action: 'buy', amount: '$32,000', pnl: '+$9,600', time: '3h ago' },
      { id: '2', token: 'SHIB', tokenIcon: 'https://i.pravatar.cc/40?img=64', action: 'sell', amount: '$18,500', pnl: '+$5,550', time: '8h ago' },
    ],
  },
  trader_lesabre: {
    username: 'lesabre',
    name: 'LeSabre',
    avatar: getPFPFromSeed(52),
    bio: 'Swing trader. Patience pays.',
    followers: 6754,
    following: 89,
    totalPnL: '+$480,123.45',
    winRate: '81%',
    trades: 654,
    bestTrade: '+$54,321.00',
    recentTrades: [
      { id: '1', token: 'SOL', tokenIcon: 'https://i.pravatar.cc/40?img=65', action: 'sell', amount: '$89,000', pnl: '+$26,700', time: '1h ago' },
    ],
  },
  trader_cryptoking: {
    username: 'cryptoking',
    name: 'Crypto King',
    avatar: getPFPFromSeed(53),
    bio: 'Trading since 2017. Never selling.',
    followers: 15234,
    following: 312,
    totalPnL: '+$412,567.32',
    winRate: '69%',
    trades: 2134,
    bestTrade: '+$78,900.00',
    recentTrades: [
      { id: '1', token: 'ETH', tokenIcon: 'https://i.pravatar.cc/40?img=66', action: 'buy', amount: '$120,000', pnl: '+$18,000', time: '30m ago' },
      { id: '2', token: 'BTC', tokenIcon: 'https://i.pravatar.cc/40?img=67', action: 'buy', amount: '$250,000', pnl: '+$37,500', time: '2h ago' },
    ],
  },
  trader_defiwhale: {
    username: 'defi_whale',
    name: 'DeFi Whale',
    avatar: getPFPFromSeed(54),
    bio: 'Yield farming expert. DeFi maximalist.',
    followers: 9876,
    following: 178,
    totalPnL: '+$389,234.56',
    winRate: '74%',
    trades: 876,
    bestTrade: '+$45,678.90',
    recentTrades: [
      { id: '1', token: 'UNI', tokenIcon: 'https://i.pravatar.cc/40?img=68', action: 'sell', amount: '$56,000', pnl: '+$11,200', time: '4h ago' },
    ],
  },
};

export default function TraderProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();

  // Use predefined data if available, otherwise generate from ID
  const trader = useMemo(() => {
    if (tradersData[id ?? '']) {
      return tradersData[id ?? ''];
    }
    // Generate trader data dynamically based on ID
    return generateTraderData(id ?? '');
  }, [id]);

  // Generate random followers/following for each trader
  const randomStats = useMemo(() => generateRandomStats(id ?? ''), [id]);

  const formatNumber = (num: number) => {
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
    return num.toString();
  };

  const handleCopyAddress = async () => {
    await Clipboard.setStringAsync(id ?? '');
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        {/* Header */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 }}>
          <Pressable onPress={() => router.back()} className="active:opacity-60" style={{ padding: 4 }}>
            <ChevronLeft size={28} color={colors.text} strokeWidth={2} />
          </Pressable>
          <Text style={{ color: colors.text, fontSize: 18, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>Profile</Text>
          <Pressable className="active:opacity-60" style={{ padding: 4 }}>
            <Share2 size={22} color={colors.text} strokeWidth={2} />
          </Pressable>
        </View>

        <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
          {/* Profile Header */}
          <View style={{ alignItems: 'center', paddingVertical: 20 }}>
            <Image
              source={{ uri: trader.avatar }}
              style={{ width: 100, height: 100, borderRadius: 50, borderWidth: 3, borderColor: colors.primary }}
            />
            <Text style={{ color: colors.text, fontSize: 24, fontWeight: '700', marginTop: 16, letterSpacing: -0.5 , fontFamily: 'SFProRounded-Semibold'}}>
              {trader.name}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 16, marginTop: 4 , fontFamily: 'SFProRounded-Semibold'}}>
              @{trader.username}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 14, marginTop: 8, textAlign: 'center', paddingHorizontal: 40 , fontFamily: 'SFProRounded-Semibold'}}>
              {trader.bio}
            </Text>

            {/* Follower Stats */}
            <View style={{ flexDirection: 'row', marginTop: 20, gap: 40 }}>
              <View style={{ alignItems: 'center' }}>
                <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' , fontFamily: 'SFProRounded-Semibold'}}>{formatNumber(randomStats.followers)}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 13 , fontFamily: 'SFProRounded-Semibold'}}>Followers</Text>
              </View>
              <View style={{ alignItems: 'center' }}>
                <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' , fontFamily: 'SFProRounded-Semibold'}}>{formatNumber(randomStats.following)}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 13 , fontFamily: 'SFProRounded-Semibold'}}>Following</Text>
              </View>
              <View style={{ alignItems: 'center' }}>
                <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' , fontFamily: 'SFProRounded-Semibold'}}>{trader.trades}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 13 , fontFamily: 'SFProRounded-Semibold'}}>Trades</Text>
              </View>
            </View>

            {/* Action Buttons */}
            <View style={{ flexDirection: 'row', marginTop: 20, gap: 12 }}>
              <Pressable
                style={{
                  backgroundColor: colors.primary,
                  paddingHorizontal: 32,
                  paddingVertical: 12,
                  borderRadius: 24,
                }}
                className="active:opacity-80"
              >
                <Text style={{ color: colors.background, fontSize: 15, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>Follow</Text>
              </Pressable>
              <Pressable
                onPress={handleCopyAddress}
                style={{
                  backgroundColor: colors.card,
                  paddingHorizontal: 20,
                  paddingVertical: 12,
                  borderRadius: 24,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                }}
                className="active:opacity-80"
              >
                <Copy size={16} color={colors.text} strokeWidth={2} />
                <Text style={{ color: colors.text, fontSize: 15, fontWeight: '500' , fontFamily: 'SFProRounded-Semibold'}}>Copy</Text>
              </Pressable>
            </View>
          </View>

          {/* Stats Cards */}
          <View style={{ flexDirection: 'row', paddingHorizontal: 16, gap: 12, marginTop: 8 }}>
            <View style={{ flex: 1, backgroundColor: colors.card, borderRadius: 16, padding: 16 }}>
              <Text style={{ color: colors.textSecondary, fontSize: 13 , fontFamily: 'SFProRounded-Semibold'}}>Total P&L</Text>
              <Text style={{ color: colors.primary, fontSize: 20, fontWeight: '700', marginTop: 4 , fontFamily: 'SFProRounded-Semibold'}}>{trader.totalPnL}</Text>
            </View>
            <View style={{ flex: 1, backgroundColor: colors.card, borderRadius: 16, padding: 16 }}>
              <Text style={{ color: colors.textSecondary, fontSize: 13 , fontFamily: 'SFProRounded-Semibold'}}>Win Rate</Text>
              <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700', marginTop: 4 , fontFamily: 'SFProRounded-Semibold'}}>{trader.winRate}</Text>
            </View>
          </View>

          <View style={{ paddingHorizontal: 16, marginTop: 12 }}>
            <View style={{ backgroundColor: colors.card, borderRadius: 16, padding: 16 }}>
              <Text style={{ color: colors.textSecondary, fontSize: 13 , fontFamily: 'SFProRounded-Semibold'}}>Best Trade</Text>
              <Text style={{ color: colors.primary, fontSize: 20, fontWeight: '700', marginTop: 4 , fontFamily: 'SFProRounded-Semibold'}}>{trader.bestTrade}</Text>
            </View>
          </View>

          {/* Recent Trades */}
          <View style={{ marginTop: 24, paddingHorizontal: 16 }}>
            <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700', marginBottom: 12 , fontFamily: 'SFProRounded-Semibold'}}>Recent Trades</Text>
            {trader.recentTrades.length > 0 ? (
              trader.recentTrades.map((trade) => (
                <View
                  key={trade.id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: colors.card,
                    borderRadius: 12,
                    padding: 14,
                    marginBottom: 8,
                  }}
                >
                  <Image source={{ uri: trade.tokenIcon }} style={{ width: 40, height: 40, borderRadius: 20 }} />
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>{trade.token}</Text>
                      <View style={{
                        backgroundColor: trade.action === 'buy' ? 'rgba(76, 175, 80, 0.2)' : 'rgba(244, 67, 54, 0.2)',
                        paddingHorizontal: 8,
                        paddingVertical: 2,
                        borderRadius: 4,
                      }}>
                        <Text style={{
                          color: trade.action === 'buy' ? '#4CAF50' : '#F44336',
                          fontSize: 11,
                          fontWeight: '600',
                          textTransform: 'uppercase',
                         fontFamily: 'SFProRounded-Semibold'}}>
                          {trade.action}
                        </Text>
                      </View>
                    </View>
                    <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 2 , fontFamily: 'SFProRounded-Semibold'}}>{trade.amount} • {trade.time}</Text>
                  </View>
                  <Text style={{ color: colors.primary, fontSize: 15, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>{trade.pnl}</Text>
                </View>
              ))
            ) : (
              <View style={{ backgroundColor: colors.card, borderRadius: 12, padding: 24, alignItems: 'center' }}>
                <Text style={{ color: colors.textSecondary, fontSize: 15 , fontFamily: 'SFProRounded-Semibold'}}>No recent trades</Text>
              </View>
            )}
          </View>

          <View style={{ height: 100 }} />
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
