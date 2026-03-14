import { View, Text, Pressable } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@/lib/theme-store';
import { useWalletStore } from '@/lib/wallet-store';
import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';

const triggerHaptic = () => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
};

export default function SwapSuccessScreen() {
  const { colors } = useTheme();
  const refreshBalances = useWalletStore((s) => s.refreshBalances);
  const params = useLocalSearchParams<{
    amount?: string;
    symbol?: string;
    image?: string;
    type?: string;
    signature?: string;
  }>();

  const amount = params.amount || '0';
  const symbol = params.symbol || 'TOKEN';
  const image = params.image;
  const type = params.type || 'buy';
  const signature = params.signature || '';

  // Trigger heavy haptic and poll for balance updates (indexer lag is normal)
  useEffect(() => {
    // Heavy haptic feedback for successful swap
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);

    // Poll for wallet balances - indexers can lag a few seconds after tx
    // Refresh immediately, then every 1.5s for up to 15 seconds
    const pollIntervals = [0, 1500, 3000, 4500, 6000, 7500, 9000, 10500, 12000, 15000];
    const timers = pollIntervals.map((delay, index) =>
      setTimeout(() => {
        console.log(`[SwapSuccess] Refreshing wallet balances (attempt ${index + 1}/${pollIntervals.length})...`);
        refreshBalances();
      }, delay)
    );

    return () => {
      timers.forEach(clearTimeout);
    };
  }, []);

  const handleBuyAgain = () => {
    triggerHaptic();
    router.back();
  };

  const handleClose = () => {
    triggerHaptic();
    // Go back to the token page or home
    router.dismissAll();
    router.push('/(tabs)');
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaView className="flex-1" edges={['top', 'bottom']}>
        {/* Drag indicator */}
        <View style={{ alignItems: 'center', paddingTop: 12 }}>
          <View
            style={{
              width: 36,
              height: 5,
              borderRadius: 2.5,
              backgroundColor: colors.textTertiary,
            }}
          />
        </View>

        {/* Content */}
        <View className="flex-1 items-center justify-center px-8">
          <Text
            style={{
              color: colors.textSecondary,
              fontSize: 18,
              fontWeight: '500',
              marginBottom: 16,
              letterSpacing: -0.3,
             fontFamily: 'SFProRounded-Semibold'}}
          >
            {type === 'send' ? 'You sent' : `You ${type === 'buy' ? 'bought' : 'sold'}`}
          </Text>

          <Text
            style={{
              color: colors.text,
              fontSize: 72,
              fontWeight: '700',
              letterSpacing: -2,
             fontFamily: 'SFProRounded-Semibold'}}
          >
            ${amount}
          </Text>

          {/* Token with image */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              marginTop: 20,
            }}
          >
            {image ? (
              <Image
                source={{ uri: image }}
                style={{ width: 28, height: 28, borderRadius: 14, marginRight: 10 }}
              />
            ) : (
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  backgroundColor: colors.card,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginRight: 10,
                }}
              >
                <Text style={{ color: colors.text, fontSize: 10, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>
                  {symbol.slice(0, 2)}
                </Text>
              </View>
            )}
            <Text
              style={{
                color: colors.textSecondary,
                fontSize: 18,
                fontWeight: '500',
                letterSpacing: -0.3,
               fontFamily: 'SFProRounded-Semibold'}}
            >
              {symbol}
            </Text>
          </View>
        </View>

        {/* Bottom buttons */}
        <View className="px-5 pb-4">
          {/* Buy again */}
          <Pressable
            onPress={handleBuyAgain}
            style={{ alignItems: 'center', paddingVertical: 16, marginBottom: 12 }}
            className="active:opacity-60"
          >
            <Text
              style={{
                color: colors.primary,
                fontSize: 17,
                fontWeight: '600',
                letterSpacing: -0.4,
               fontFamily: 'SFProRounded-Semibold'}}
            >
              {type === 'send' ? 'Send more' : type === 'buy' ? 'Buy again' : 'Sell more'}
            </Text>
          </Pressable>

          {/* Close button */}
          <Pressable
            onPress={handleClose}
            style={{
              backgroundColor: colors.card,
              borderRadius: 14,
              paddingVertical: 18,
              alignItems: 'center',
            }}
            className="active:opacity-80"
          >
            <Text
              style={{
                color: colors.text,
                fontSize: 17,
                fontWeight: '600',
                letterSpacing: -0.4,
               fontFamily: 'SFProRounded-Semibold'}}
            >
              Close
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}
