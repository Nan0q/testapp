import { View, Text, ScrollView, Pressable, RefreshControl, ActivityIndicator } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useState, useCallback, useMemo, useEffect, useRef, memo } from 'react';
import { router } from 'expo-router';
import { PlusCircle, Bell, X } from 'lucide-react-native';
import { fetchTrendingTokens, formatMarketCap, clearProfileCache, EnrichedToken, fetchTokenPairs } from '@/lib/dexscreener';
import Svg, { Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/lib/theme-store';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, withSpring, Easing } from 'react-native-reanimated';
import { Image as ExpoImage } from 'expo-image';

const BurstLogo = require('../../../assets/images/burst-logo.png');

// Chain logo mapping
const chainLogos: Record<string, any> = {
  solana: require('../../../assets/images/chain-solana.jpg'),
  ethereum: require('../../../assets/images/chain-eth.jpg'),
  eth: require('../../../assets/images/chain-eth.jpg'),
  bsc: require('../../../assets/images/chain-bnb.jpg'),
  bnb: require('../../../assets/images/chain-bnb.jpg'),
  base: require('../../../assets/images/chain-base.jpg'),
};

// Generate a sparkline path based on price change
function generateSparklinePath(priceChange: number, width: number, height: number): string {
  const seed = Math.abs(priceChange * 1000);
  const points: number[] = [];
  const numPoints = 12;

  for (let i = 0; i < numPoints; i++) {
    const variation = Math.sin(seed + i * 0.7) * 0.3 + Math.cos(seed * 0.5 + i) * 0.2;
    const trend = priceChange >= 0
      ? (i / numPoints) * 0.4
      : (1 - i / numPoints) * 0.4;
    points.push(0.3 + variation + trend);
  }

  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const normalized = points.map(p => ((p - min) / range) * 0.8 + 0.1);

  const stepX = width / (numPoints - 1);
  let path = `M 0 ${height - normalized[0] * height}`;

  for (let i = 1; i < numPoints; i++) {
    const x = i * stepX;
    const y = height - normalized[i] * height;
    const prevX = (i - 1) * stepX;
    const prevY = height - normalized[i - 1] * height;
    const cpX = (prevX + x) / 2;
    path += ` Q ${cpX} ${prevY} ${x} ${y}`;
  }

  return path;
}

const Sparkline = memo(function Sparkline({ priceChange, width = 60, height = 28, primaryColor, dangerColor }: { priceChange: number; width?: number; height?: number; primaryColor: string; dangerColor: string }) {
  const color = priceChange >= 0 ? primaryColor : dangerColor;
  const path = useMemo(() => generateSparklinePath(priceChange, width, height), [priceChange, width, height]);

  return (
    <Svg width={width} height={height}>
      <Path
        d={path}
        stroke={color}
        strokeWidth={1.5}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

interface TokenRowProps {
  token: EnrichedToken;
  liveMarketCap?: number;
  lastTxType?: 'buy' | 'sell';
  colors: {
    background: string;
    card: string;
    text: string;
    textSecondary: string;
    primary: string;
    danger: string;
  };
}

// Memoized token image component to prevent flickering
const TokenImage = memo(function TokenImage({ icon, symbol, cardColor, textSecondaryColor }: { icon?: string; symbol: string; cardColor: string; textSecondaryColor: string }) {
  const [imageError, setImageError] = useState(false);
  const hasValidIcon = icon && icon.startsWith('http') && !imageError;

  if (hasValidIcon) {
    return (
      <Image
        source={{ uri: icon }}
        style={{ width: 44, height: 44, borderRadius: 22 }}
        contentFit="cover"
        cachePolicy="memory-disk"
        recyclingKey={icon}
        transition={150}
        onError={() => setImageError(true)}
      />
    );
  }

  return (
    <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: cardColor, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: textSecondaryColor, fontWeight: '600', fontSize: 15 , fontFamily: 'SFProRounded-Semibold'}}>{symbol.slice(0, 2)}</Text>
    </View>
  );
});

// Chain badge component
const ChainBadge = memo(function ChainBadge({ chainId, backgroundColor }: { chainId: string; backgroundColor: string }) {
  const logo = chainLogos[chainId];

  if (!logo) {
    // Fallback: show chain abbreviation
    const abbr = chainId.slice(0, 3).toUpperCase();
    return (
      <View style={{
        width: 18,
        height: 18,
        borderRadius: 9,
        borderWidth: 2,
        borderColor: backgroundColor,
        backgroundColor: '#333',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
        <Text style={{ color: '#fff', fontSize: 8, fontWeight: '700' , fontFamily: 'SFProRounded-Semibold'}}>{abbr}</Text>
      </View>
    );
  }

  return (
    <View style={{
      width: 18,
      height: 18,
      borderRadius: 9,
      borderWidth: 2,
      borderColor: backgroundColor,
      overflow: 'hidden',
    }}>
      <Image source={logo} style={{ width: 14, height: 14 }} cachePolicy="memory-disk" />
    </View>
  );
});

const TokenRow = memo(function TokenRow({ token, liveMarketCap, lastTxType, colors }: TokenRowProps) {
  const displayMarketCap = liveMarketCap ?? token.marketCap;
  const isPositive = token.priceChange24h >= 0;

  // Animated flash on market cap text when it updates
  const flashOpacity = useSharedValue(0);
  const prevMarketCapRef = useRef(displayMarketCap);

  useEffect(() => {
    if (liveMarketCap && prevMarketCapRef.current !== liveMarketCap) {
      prevMarketCapRef.current = liveMarketCap;
      // Trigger flash
      flashOpacity.value = 0.6;
      flashOpacity.value = withTiming(0, { duration: 600, easing: Easing.out(Easing.cubic) });
    }
  }, [liveMarketCap]);

  const flashBgStyle = useAnimatedStyle(() => ({
    backgroundColor: lastTxType === 'sell'
      ? `rgba(255, 69, 58, ${flashOpacity.value})`
      : `rgba(52, 199, 89, ${flashOpacity.value})`,
  }));

  return (
    <Pressable
      className="flex-row items-center py-4 active:opacity-70"
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        router.push(`/token/${token.id}`);
      }}
    >
      <View style={{ position: 'relative' }}>
        <TokenImage icon={token.icon} symbol={token.symbol} cardColor={colors.card} textSecondaryColor={colors.textSecondary} />
        {/* Chain logo badge */}
        <View style={{
          position: 'absolute',
          bottom: -2,
          right: -2,
        }}>
          <ChainBadge chainId={token.chainId} backgroundColor={colors.background} />
        </View>
      </View>
      <View style={{ width: 140 }} className="flex-1 ml-3">
        <Text style={{ color: colors.text, fontWeight: '600', fontSize: 17, letterSpacing: -0.4 , fontFamily: 'SFProRounded-Semibold'}} numberOfLines={1}>
          {token.name}
        </Text>
        <Text style={{ color: colors.textSecondary, fontSize: 15, marginTop: 2, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>{token.symbol}</Text>
      </View>
      <View style={{ width: 70, alignItems: 'center', justifyContent: 'center' }}>
        <Sparkline priceChange={token.priceChange24h} primaryColor={colors.primary} dangerColor={colors.danger} />
      </View>
      <Animated.View style={[{ minWidth: 100, alignItems: 'flex-end', borderRadius: 6, paddingVertical: 2, paddingHorizontal: 4 }, flashBgStyle]}>
        <Text style={{
          color: colors.text,
          fontWeight: '600',
          fontSize: 17,
          letterSpacing: -0.4,
         fontFamily: 'SFProRounded-Semibold'}}>
          {formatMarketCap(displayMarketCap)}
        </Text>
        <Text numberOfLines={1} style={{ color: isPositive ? colors.primary : colors.danger, fontSize: 14, marginTop: 2, letterSpacing: -0.2, fontFamily: 'SFProRounded-Semibold' }}>
          {isPositive ? '+' : ''}{token.priceChange24h.toFixed(2)}%
        </Text>
      </Animated.View>
    </Pressable>
  );
});

export default function HomeScreen() {
  const { colors } = useTheme();
  const [refreshing, setRefreshing] = useState(false);
  const [showBanner, setShowBanner] = useState(false);
  const [bannerVisible, setBannerVisible] = useState(true);
  // Store live market caps: key -> { marketCapUsd, txType }
  const [liveData, setLiveData] = useState<Map<string, { marketCapUsd: number; txType: 'buy' | 'sell' }>>(new Map());

  // Banner animation
  const bannerOpacity = useSharedValue(0);
  const bannerTranslateY = useSharedValue(-40);
  const bannerScale = useSharedValue(0.9);

  const bannerAnimatedStyle = useAnimatedStyle(() => ({
    opacity: bannerOpacity.value,
    transform: [
      { translateY: bannerTranslateY.value },
      { scale: bannerScale.value },
    ],
  }));

  // Show banner after delay with smooth spring animation
  useEffect(() => {
    if (bannerVisible) {
      // Reset animation values
      bannerOpacity.value = 0;
      bannerTranslateY.value = -40;
      bannerScale.value = 0.9;

      const timer = setTimeout(() => {
        setShowBanner(true);
        // Smooth ease-out for opacity
        bannerOpacity.value = withTiming(1, { duration: 600, easing: Easing.out(Easing.cubic) });
        // Spring animation for position - feels more natural
        bannerTranslateY.value = withSpring(0, { damping: 15, stiffness: 100 });
        // Smooth scale
        bannerScale.value = withSpring(1, { damping: 12, stiffness: 100 });
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, []);

  const dismissBanner = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    bannerOpacity.value = withTiming(0, { duration: 300, easing: Easing.in(Easing.cubic) });
    bannerTranslateY.value = withTiming(-30, { duration: 300, easing: Easing.in(Easing.cubic) });
    bannerScale.value = withTiming(0.9, { duration: 300, easing: Easing.in(Easing.cubic) });
    setTimeout(() => {
      setShowBanner(false);
      setBannerVisible(false);
    }, 300);
  }, []);

  // Memoize the colors object passed to TokenRow to prevent unnecessary re-renders
  const tokenRowColors = useMemo(() => ({
    background: colors.background,
    card: colors.card,
    text: colors.text,
    textSecondary: colors.textSecondary,
    primary: colors.primary,
    danger: colors.danger,
  }), [colors.background, colors.card, colors.text, colors.textSecondary, colors.primary, colors.danger]);

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    refetch,
    isLoading,
    error,
  } = useInfiniteQuery({
    queryKey: ['trending-tokens'],
    queryFn: ({ pageParam = 0 }) => fetchTrendingTokens(pageParam, 20),
    getNextPageParam: (lastPage) => {
      if (lastPage.hasMore) {
        return lastPage.currentPage + 1;
      }
      return undefined;
    },
    initialPageParam: 0,
    staleTime: 15000,
    refetchInterval: 30000,
  });

  const tokens = data?.pages.flatMap(page => page.tokens) ?? [];
  const totalCount = data?.pages[0]?.totalCount ?? 0;

  // Prefetch token images for faster display
  useEffect(() => {
    if (tokens.length > 0) {
      const imageUrls = tokens
        .filter(t => t.icon && t.icon.startsWith('http'))
        .map(t => t.icon)
        .slice(0, 30);
      if (imageUrls.length > 0) {
        ExpoImage.prefetch(imageUrls);
      }
    }
  }, [tokens.length]);

  // Stable key so effects don't re-fire on every render
  const tokenAddressesKey = useMemo(
    () => tokens.map(t => `${t.chainId}:${t.tokenAddress}`).join(','),
    [tokens]
  );

  // Poll DexScreener every 3s for fresh market caps - fast live updates
  useEffect(() => {
    if (tokens.length === 0) return;

    const poll = async () => {
      try {
        // DexScreener supports up to 30 addresses per call
        const addresses = tokens.slice(0, 30).map(t => t.tokenAddress);
        const pairs = await fetchTokenPairs(addresses);

        // Best pair per token (highest liquidity), keyed by chainId:address
        const pairMap = new Map<string, number>();
        for (const pair of pairs) {
          const key = `${pair.chainId}:${pair.baseToken.address}`;
          const mc = pair.marketCap ?? pair.fdv ?? 0;
          if (mc > (pairMap.get(key) ?? 0)) {
            pairMap.set(key, mc);
          }
        }

        setLiveData(prev => {
          const next = new Map(prev);
          for (const token of tokens) {
            const key = `${token.chainId}:${token.tokenAddress}`;
            const mc = pairMap.get(key);
            if (mc && mc > 0) {
              const cur = next.get(key);
              const txType: 'buy' | 'sell' = cur && mc > cur.marketCapUsd ? 'buy' : 'sell';
              // Only update if the value actually changed (avoid useless re-renders)
              if (!cur || Math.abs(cur.marketCapUsd - mc) > 10) {
                next.set(key, { marketCapUsd: mc, txType });
              }
            }
          }
          return next;
        });
      } catch {
        // silent — will retry next interval
      }
    };

    // First poll after 200ms, then every 2s for fast updates
    const initial = setTimeout(poll, 200);
    const interval = setInterval(poll, 2000);

    return () => {
      clearTimeout(initial);
      clearInterval(interval);
    };
  }, [tokenAddressesKey]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    clearProfileCache();
    setLiveData(new Map()); // Clear live data on refresh
    await refetch();
    setRefreshing(false);
  }, [refetch]);

  const handleLoadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaView className="flex-1" edges={['top']}>
        {/* Header */}
        <View className="px-5 pt-2 pb-4">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center">
              <Image
                source={BurstLogo}
                style={{ width: 32, height: 32 }}
                contentFit="contain"
                cachePolicy="memory-disk"
              />
              <Text style={{ color: colors.text, fontSize: 22, fontWeight: '700', marginLeft: 10, letterSpacing: -0.5 , fontFamily: 'SFProRounded-Bold'}}>Burst</Text>
            </View>
            <View className="flex-row items-center">
              <Pressable
                className="w-10 h-10 rounded-full items-center justify-center active:opacity-60"
                onPress={() => router.push('/create')}
              >
                <PlusCircle size={22} color={colors.text} strokeWidth={1.5} />
              </Pressable>
              <Pressable
                className="w-10 h-10 rounded-full items-center justify-center active:opacity-60"
                onPress={() => router.push('/notifications')}
              >
                <Bell size={22} color={colors.text} strokeWidth={1.5} />
              </Pressable>
            </View>
          </View>
        </View>

        {/* Token Count Banner - Animated */}
        {showBanner && (
          <Animated.View style={[{ marginHorizontal: 20, marginBottom: 12 }, bannerAnimatedStyle]}>
            <Pressable onPress={handleRefresh} className="active:opacity-70">
              <View style={{ position: 'relative', overflow: 'hidden' }}>
                <Image
                  source={{ uri: 'https://kvzwukjcvwcopmtqkiih.supabase.co/storage/v1/object/public/Burst%20Medals%20+%20Banner/Untitled%20design%20(39).png' }}
                  style={{ width: '100%', height: 64, borderRadius: 20 }}
                  contentFit="contain"
                />
              </View>
            </Pressable>
          </Animated.View>
        )}

        {/* Token List */}
        {isLoading && tokens.length === 0 ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator size="large" color="#ffffff" />
            <Text style={{ color: colors.textSecondary, fontSize: 15, marginTop: 16, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>Loading trending tokens...</Text>
          </View>
        ) : error ? (
          <View className="flex-1 items-center justify-center px-8">
            <Text style={{ color: colors.danger, fontSize: 17, textAlign: 'center', letterSpacing: -0.4 , fontFamily: 'SFProRounded-Semibold'}}>Failed to load tokens</Text>
            <Pressable
              style={{ marginTop: 16, backgroundColor: colors.card, paddingHorizontal: 24, paddingVertical: 14, borderRadius: 12 }}
              onPress={handleRefresh}
            >
              <Text style={{ color: colors.text, fontSize: 17, fontWeight: '600', letterSpacing: -0.4 , fontFamily: 'SFProRounded-Bold'}}>Retry</Text>
            </Pressable>
          </View>
        ) : (
          <ScrollView
            className="flex-1 px-4"
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={handleRefresh}
                tintColor={colors.primary}
              />
            }
            onScroll={({ nativeEvent }) => {
              const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
              const isCloseToBottom = layoutMeasurement.height + contentOffset.y >= contentSize.height - 300;

              if (isCloseToBottom && hasNextPage) {
                handleLoadMore();
              }
            }}
            scrollEventThrottle={200}
          >
            {tokens.map((token) => {
              const key = `${token.chainId}:${token.tokenAddress}`;
              const live = liveData.get(key);
              return (
                <TokenRow
                  key={key}
                  token={token}
                  liveMarketCap={live?.marketCapUsd}
                  lastTxType={live?.txType}
                  colors={tokenRowColors}
                />
              );
            })}
            {isFetchingNextPage && (
              <View className="py-6 items-center">
                <ActivityIndicator size="small" color="#ffffff" />
              </View>
            )}
            <View className="h-24" />
          </ScrollView>
        )}
      </SafeAreaView>
    </View>
  );
}
