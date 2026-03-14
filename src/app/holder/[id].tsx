import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Image,
  ActivityIndicator,
  Share as RNShare,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, router } from 'expo-router';
import {
  ChevronLeft,
  Share,
  Clock,
  ChevronUp,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/lib/theme-store';

const triggerHaptic = () => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
};

const SOL_PRICE_USD = 170;

// Chain icons
const chainIcons: Record<string, any> = {
  solana: require('../../../assets/images/chain-solana.jpg'),
  ethereum: require('../../../assets/images/chain-eth.jpg'),
  base: require('../../../assets/images/chain-base.jpg'),
  bsc: require('../../../assets/images/chain-bnb.jpg'),
};

interface DexPosition {
  name: string;
  symbol: string;
  imageUrl: string;
  address: string;
  amount: string;
  value: string;
  change: string;
  isPositive: boolean;
  chainId: string;
}

// Seeded random number generator so each holder gets consistent but different coins
function seededRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807 + 0) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// Fetch trending coins from DexScreener and pick random ones for each holder
async function fetchDexPositions(holderId: string, maxPositions: number): Promise<DexPosition[]> {
  if (maxPositions <= 0) return [];

  try {
    // Generate seed from holder ID for consistent random selection
    let seed = 0;
    for (let i = 0; i < holderId.length; i++) {
      seed = ((seed << 5) - seed + holderId.charCodeAt(i)) | 0;
    }
    const rng = seededRandom(Math.abs(seed) || 1);

    // Fetch trending tokens from DexScreener
    const response = await fetch('https://api.dexscreener.com/token-boosts/top/v1');
    if (!response.ok) return [];
    const data = await response.json();
    const tokens = data || [];
    if (tokens.length === 0) return [];

    // Shuffle tokens using seeded random for this holder
    const shuffled = [...tokens].sort(() => rng() - 0.5);

    // Pick a random starting point for this holder
    const startOffset = Math.floor(rng() * Math.max(1, shuffled.length - maxPositions));

    const positions: DexPosition[] = [];
    const seen = new Set<string>();

    for (let i = startOffset; i < shuffled.length && positions.length < maxPositions; i++) {
      const token = shuffled[i];
      const addr = token.tokenAddress;
      if (!addr || seen.has(addr)) continue;
      seen.add(addr);

      // Icon is just an ID - construct full CDN URL
      const iconId = token.icon || '';
      if (!iconId) continue;
      const imgUrl = `https://cdn.dexscreener.com/cms/images/${iconId}?width=64&height=64&quality=95&format=auto`;

      // Extract name from description (first few words) or use address
      const desc = token.description || '';
      const tokenName = desc.split(/[.!,\n]/)[0]?.trim().slice(0, 30) || addr.slice(0, 8);
      // Generate a symbol from the name or address
      const tokenSymbol = tokenName.split(' ')[0]?.toUpperCase().slice(0, 6) || addr.slice(0, 4).toUpperCase();
      const chainId = token.chainId || 'solana';

      // Varied holding values - some small, some medium, some larger
      const valueTier = Math.floor(rng() * 100);
      let value: number;
      let amount: number;
      if (valueTier < 40) {
        // 40% have tiny holdings ($5-$80)
        value = 5 + rng() * 75;
        amount = 500 + rng() * 15000;
      } else if (valueTier < 70) {
        // 30% have small holdings ($80-$400)
        value = 80 + rng() * 320;
        amount = 15000 + rng() * 80000;
      } else if (valueTier < 90) {
        // 20% have medium holdings ($400-$1500)
        value = 400 + rng() * 1100;
        amount = 80000 + rng() * 300000;
      } else {
        // 10% have larger holdings ($1500-$5000)
        value = 1500 + rng() * 3500;
        amount = 300000 + rng() * 1000000;
      }
      const priceChange = (rng() * 60 - 20); // -20% to +40%

      positions.push({
        name: tokenName,
        symbol: tokenSymbol,
        imageUrl: imgUrl,
        address: addr,
        amount: Math.floor(amount).toLocaleString(),
        value: `$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        change: `${priceChange >= 0 ? '+' : ''}${priceChange.toFixed(2)}%`,
        isPositive: priceChange >= 0,
        chainId,
      });
    }

    return positions;
  } catch (e) {
    console.log('[HolderProfile] DexScreener fetch failed:', e);
    return [];
  }
}

export default function HolderProfileScreen() {
  const params = useLocalSearchParams<{
    id: string;
    name: string;
    avatar: string;
    value: string;
    followers: string;
    age: string;
    holding: string;
    percent: string;
    hasTwitter: string;
    bio: string;
    positionCount: string;
    coinIcons: string;
  }>();
  const { colors } = useTheme();
  const [positionsExpanded, setPositionsExpanded] = useState(true);
  const [positions, setPositions] = useState<DexPosition[]>([]);
  const [loadingPositions, setLoadingPositions] = useState(true);
  const [isFollowing, setIsFollowing] = useState(false);
  const [showTransactions, setShowTransactions] = useState(false);

  const holderId = params.id || '1';
  const holderName = params.name || 'Unknown';
  const holderAvatar = params.avatar || 'https://i.pravatar.cc/100?img=1';
  const holderFollowers = parseInt(params.followers || '0', 10);
  const holderBio = params.bio || '';
  const positionCount = parseInt(params.positionCount || '3', 10);

  const handleName = holderName.toLowerCase().replace(/\s/g, '_');

  // Generate random but consistent following count and cash balance per holder
  let holderSeed = 0;
  for (let i = 0; i < holderId.length; i++) {
    holderSeed = ((holderSeed << 5) - holderSeed + holderId.charCodeAt(i)) | 0;
  }
  holderSeed = Math.abs(holderSeed) || 1;

  // More varied following count - use different seeds for different values
  const followingSeed = (holderSeed * 31) % 2147483647;
  const followerSeed = (holderSeed * 17) % 2147483647;

  // Following: new app so keep low - 0-50 range mostly
  const followingTier = followingSeed % 100;
  let followingCount: number;
  if (followingTier < 50) {
    // 50% follow very few (0-12)
    followingCount = followingSeed % 13;
  } else if (followingTier < 85) {
    // 35% follow some (12-35)
    followingCount = 12 + ((followingSeed * 3) % 23);
  } else {
    // 15% follow more (35-60)
    followingCount = 35 + ((followingSeed * 7) % 25);
  }

  // Followers: new app so keep low - 0-80 range mostly
  const followerTier = followerSeed % 100;
  let adjustedFollowers: number;
  if (followerTier < 55) {
    // 55% have very few followers (0-15)
    adjustedFollowers = followerSeed % 16;
  } else if (followerTier < 85) {
    // 30% have some followers (15-45)
    adjustedFollowers = 15 + ((followerSeed * 3) % 30);
  } else {
    // 15% have more followers (45-100)
    adjustedFollowers = 45 + ((followerSeed * 7) % 55);
  }

  // Cash balance - much more varied ($50 - $25K)
  const cashSeed = (holderSeed * 23) % 2147483647;
  const cashTier = cashSeed % 100;
  let cashBalanceUsd: number;
  if (cashTier < 45) {
    // 45% have small balance ($50-$500)
    cashBalanceUsd = 50 + (cashSeed % 450);
  } else if (cashTier < 75) {
    // 30% have moderate balance ($500-$3000)
    cashBalanceUsd = 500 + ((cashSeed * 3) % 2500);
  } else if (cashTier < 92) {
    // 17% have good balance ($3000-$12000)
    cashBalanceUsd = 3000 + ((cashSeed * 7) % 9000);
  } else {
    // 8% have high balance ($12000-$25000)
    cashBalanceUsd = 12000 + ((cashSeed * 11) % 13000);
  }
  const cashBalanceSol = cashBalanceUsd / SOL_PRICE_USD;

  // Parse coin icons passed from leaderboard
  const passedCoinIcons = params.coinIcons ? params.coinIcons.split(',').filter(Boolean) : [];

  useEffect(() => {
    const load = async () => {
      setLoadingPositions(true);
      // Fetch positions from DexScreener
      const data = await fetchDexPositions(holderId, Math.max(positionCount, passedCoinIcons.length));
      // If coin icons were passed from leaderboard, override the position images
      // to match what's shown in the token stack
      if (passedCoinIcons.length > 0) {
        for (let i = 0; i < Math.min(passedCoinIcons.length, data.length); i++) {
          data[i].imageUrl = passedCoinIcons[i];
        }
      }
      setPositions(data);
      setLoadingPositions(false);
    };
    load();
  }, [holderId]);

  const handleFollow = () => {
    triggerHaptic();
    setIsFollowing((prev) => !prev);
  };

  const handleShare = async () => {
    triggerHaptic();
    try {
      await RNShare.share({
        message: `Check out ${holderName}'s profile on Burst`,
      });
    } catch (_e) {
      // user cancelled
    }
  };

  const displayFollowers = isFollowing ? adjustedFollowers + 1 : adjustedFollowers;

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
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Pressable
              onPress={() => { triggerHaptic(); setShowTransactions(true); }}
              style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}
              className="active:opacity-60"
            >
              <Clock size={20} color={colors.text} strokeWidth={1.5} />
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

        {/* Transactions Sheet */}
        {showTransactions && (
          <View style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 100,
            backgroundColor: colors.background,
          }}>
            <SafeAreaView className="flex-1" edges={['top']}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8 }}>
                <Pressable
                  onPress={() => { triggerHaptic(); setShowTransactions(false); }}
                  style={{ width: 36, height: 40, alignItems: 'flex-start', justifyContent: 'center' }}
                  className="active:opacity-60"
                >
                  <ChevronLeft size={28} color={colors.text} strokeWidth={1.5} />
                </Pressable>
                <Text style={{ color: colors.text, fontSize: 17, fontWeight: '600' , fontFamily: 'SFProRounded-Bold'}}>Transactions</Text>
                <View style={{ width: 36 }} />
              </View>
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 }}>
                <Clock size={48} color={colors.textTertiary} strokeWidth={1} />
                <Text style={{ color: colors.textSecondary, fontSize: 17, fontWeight: '600', marginTop: 16 , fontFamily: 'SFProRounded-Semibold'}}>
                  No transactions yet
                </Text>
                <Text style={{ color: colors.textTertiary, fontSize: 14, marginTop: 6, textAlign: 'center' , fontFamily: 'SFProRounded-Semibold'}}>
                  This user's transaction history will appear here
                </Text>
              </View>
            </SafeAreaView>
          </View>
        )}

        <ScrollView className="flex-1" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
          {/* Profile Header */}
          <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
            {/* Avatar + Follow Button */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Image
                source={{ uri: holderAvatar }}
                style={{ width: 72, height: 72, borderRadius: 36 }}
              />
              <Pressable
                onPress={handleFollow}
                style={{
                  paddingHorizontal: 28,
                  paddingVertical: 12,
                  borderRadius: 22,
                  backgroundColor: isFollowing ? colors.backgroundTertiary : '#007AFF',
                  borderWidth: isFollowing ? 1 : 0,
                  borderColor: colors.border,
                }}
                className="active:opacity-80"
              >
                <Text style={{
                  color: isFollowing ? colors.text : '#fff',
                  fontWeight: '700',
                  fontSize: 15,
                 fontFamily: 'SFProRounded-Bold'}}>
                  {isFollowing ? 'Following' : 'Follow'}
                </Text>
              </Pressable>
            </View>

            {/* Name + Handle */}
            <View style={{ marginTop: 14 }}>
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 22, letterSpacing: -0.5 , fontFamily: 'SFProRounded-Bold'}}>
                {holderName}
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 15, marginTop: 2 , fontFamily: 'SFProRounded-Semibold'}}>
                @{handleName}
              </Text>
            </View>

            {/* Bio */}
            {holderBio ? (
              <Text style={{ color: colors.textSecondary, fontSize: 15, marginTop: 8, lineHeight: 20 , fontFamily: 'SFProRounded-Semibold'}}>
                {holderBio}
              </Text>
            ) : null}

            {/* Following / Followers */}
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 , fontFamily: 'SFProRounded-Semibold'}}>
                {followingCount}{' '}
                <Text style={{ color: colors.textSecondary, fontWeight: '400' , fontFamily: 'SFProRounded-Semibold'}}>Following</Text>
              </Text>
              <View style={{ width: 16 }} />
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 , fontFamily: 'SFProRounded-Semibold'}}>
                {displayFollowers > 1000 ? `${(displayFollowers / 1000).toFixed(1)}K` : displayFollowers.toString()}{' '}
                <Text style={{ color: colors.textSecondary, fontWeight: '400' , fontFamily: 'SFProRounded-Semibold'}}>Followers</Text>
              </Text>
            </View>

          </View>

          {/* Cash Balance */}
          <View style={{ paddingHorizontal: 16, paddingTop: 20 }}>
            <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '500' , fontFamily: 'SFProRounded-Semibold'}}>Cash balance</Text>
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 22, letterSpacing: -0.5, marginTop: 4 , fontFamily: 'SFProRounded-Bold'}}>
              ${cashBalanceUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 14, marginTop: 2 , fontFamily: 'SFProRounded-Semibold'}}>
              {cashBalanceSol.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} SOL
            </Text>
          </View>

          {/* Divider line */}
          <View style={{ height: 1, backgroundColor: colors.divider, marginHorizontal: 16, marginTop: 20 }} />

          {/* Open Positions */}
          <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
            <Pressable
              onPress={() => { triggerHaptic(); setPositionsExpanded(!positionsExpanded); }}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}
              className="active:opacity-70"
            >
              <Text style={{ color: colors.text, fontSize: 17, fontWeight: '600' , fontFamily: 'SFProRounded-Bold'}}>Open positions</Text>
              <View style={{ transform: [{ rotate: positionsExpanded ? '0deg' : '180deg' }] }}>
                <ChevronUp size={20} color={colors.textSecondary} strokeWidth={2} />
              </View>
            </Pressable>

            {loadingPositions && (
              <View style={{ paddingVertical: 24, alignItems: 'center' }}>
                <ActivityIndicator size="small" color={colors.textSecondary} />
              </View>
            )}

            {positionsExpanded && !loadingPositions && positions.map((position, index) => {
              const chainIcon = chainIcons[position.chainId];
              return (
                <Pressable
                  key={`${position.address}-${index}`}
                  onPress={() => {
                    triggerHaptic();
                    if (position.address) {
                      router.push({
                        pathname: '/token/[id]',
                        params: { id: position.address },
                      });
                    }
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingVertical: 12,
                  }}
                  className="active:opacity-70"
                >
                  <View style={{ position: 'relative' }}>
                    {position.imageUrl ? (
                      <Image
                        source={{ uri: position.imageUrl }}
                        style={{ width: 44, height: 44, borderRadius: 22 }}
                      />
                    ) : (
                      <View style={{
                        width: 44,
                        height: 44,
                        borderRadius: 22,
                        backgroundColor: colors.backgroundTertiary,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                        <Text style={{ color: colors.textSecondary, fontWeight: '700', fontSize: 14 , fontFamily: 'SFProRounded-Semibold'}}>
                          {position.symbol.slice(0, 2).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    {/* Chain badge image */}
                    {chainIcon && (
                      <View style={{
                        position: 'absolute',
                        bottom: -2,
                        right: -2,
                        width: 18,
                        height: 18,
                        borderRadius: 9,
                        borderWidth: 2,
                        borderColor: colors.background,
                        overflow: 'hidden',
                      }}>
                        <Image source={chainIcon} style={{ width: 14, height: 14 }} />
                      </View>
                    )}
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={{ color: colors.text, fontWeight: '600', fontSize: 16, letterSpacing: -0.3 , fontFamily: 'SFProRounded-Semibold'}} numberOfLines={1}>
                      {position.name}
                    </Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 2 , fontFamily: 'SFProRounded-Semibold'}} numberOfLines={1}>
                      {position.amount} {position.symbol}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', marginLeft: 8 }}>
                    <Text style={{ color: colors.text, fontWeight: '600', fontSize: 16, letterSpacing: -0.3 , fontFamily: 'SFProRounded-Semibold'}}>
                      {position.value}
                    </Text>
                    <Text style={{
                      color: position.isPositive ? colors.primary : colors.danger,
                      fontSize: 13,
                      marginTop: 2,
                      fontWeight: '500',
                     fontFamily: 'SFProRounded-Semibold'}}>
                      {position.isPositive ? '\u25B2' : '\u25BC'} {position.change.replace('+', '').replace('-', '')}
                    </Text>
                  </View>
                </Pressable>
              );
            })}

            {!loadingPositions && positions.length === 0 && (
              <Text style={{ color: colors.textSecondary, fontSize: 14, textAlign: 'center', paddingVertical: 24 , fontFamily: 'SFProRounded-Semibold'}}>
                No open positions
              </Text>
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
