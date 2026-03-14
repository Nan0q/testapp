import { View, Text, Pressable, Dimensions, ScrollView } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Copy, ExternalLink } from 'lucide-react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import { useTheme } from '@/lib/theme-store';
import { useMainWallet } from '@/lib/wallet-store';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  runOnJS,
} from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

const triggerHaptic = () => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
};

export default function TokenScreen() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{
    mint?: string;
    symbol?: string;
    name?: string;
    balance?: string;
    image?: string;
  }>();
  const mainWallet = useMainWallet();

  const mint = params.mint || '';
  const symbol = params.symbol || 'TOKEN';
  const name = params.name || 'Token';
  const balance = parseFloat(params.balance || '0');
  const image = params.image;

  const translateY = useSharedValue(0);

  const handleCopyMint = async () => {
    await Clipboard.setStringAsync(mint);
    triggerHaptic();
  };

  const dismissGesture = Gesture.Pan()
    .onUpdate((event) => {
      if (event.translationY > 0) {
        translateY.value = event.translationY;
      }
    })
    .onEnd((event) => {
      if (event.translationY > 150 || event.velocityY > 500) {
        translateY.value = withTiming(SCREEN_HEIGHT, { duration: 250 }, () => {
          runOnJS(router.back)();
        });
      } else {
        translateY.value = withSpring(0, { damping: 20, stiffness: 300 });
      }
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const shortenMint = (address: string) => {
    if (!address) return '';
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Animated.View
        style={[
          {
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: colors.overlayBackground,
          },
        ]}
      />

      <GestureDetector gesture={dismissGesture}>
        <Animated.View style={[{ flex: 1, marginTop: 60 }, animatedStyle]}>
          <View
            style={{
              flex: 1,
              backgroundColor: colors.background,
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              overflow: 'hidden',
            }}
          >
            <SafeAreaView className="flex-1" edges={['bottom']}>
              {/* Header */}
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingVertical: 16,
                  paddingHorizontal: 20,
                  borderBottomWidth: 0.5,
                  borderBottomColor: colors.backgroundTertiary,
                }}
              >
                {/* Drag indicator */}
                <View
                  style={{
                    position: 'absolute',
                    top: 8,
                    left: '50%',
                    marginLeft: -18,
                    width: 36,
                    height: 5,
                    borderRadius: 2.5,
                    backgroundColor: colors.textTertiary,
                  }}
                />

                <Pressable
                  onPress={() => {
                    triggerHaptic();
                    router.back();
                  }}
                  className="active:opacity-60"
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 18,
                    backgroundColor: colors.card,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <ArrowLeft size={20} color={colors.text} strokeWidth={2} />
                </Pressable>

                <View style={{ flex: 1, alignItems: 'center', marginTop: 8 }}>
                  <Text
                    style={{
                      color: colors.text,
                      fontSize: 17,
                      fontWeight: '600',
                      letterSpacing: -0.4,
                     fontFamily: 'SFProRounded-Semibold'}}
                  >
                    {symbol}
                  </Text>
                </View>

                <View style={{ width: 36 }} />
              </View>

              <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
                {/* Token Info */}
                <View className="items-center pt-8 pb-6">
                  {image ? (
                    <Image
                      source={{ uri: image }}
                      style={{ width: 80, height: 80, borderRadius: 40, marginBottom: 16 }}
                    />
                  ) : (
                    <View
                      style={{
                        width: 80,
                        height: 80,
                        borderRadius: 40,
                        backgroundColor: colors.backgroundTertiary,
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginBottom: 16,
                      }}
                    >
                      <Text style={{ color: colors.text, fontWeight: '700', fontSize: 24 , fontFamily: 'SFProRounded-Semibold'}}>
                        {symbol.slice(0, 2).toUpperCase()}
                      </Text>
                    </View>
                  )}

                  <Text
                    style={{
                      color: colors.text,
                      fontSize: 28,
                      fontWeight: '700',
                      letterSpacing: -0.5,
                     fontFamily: 'SFProRounded-Semibold'}}
                  >
                    {name}
                  </Text>

                  <Text
                    style={{
                      color: colors.textSecondary,
                      fontSize: 15,
                      marginTop: 4,
                      letterSpacing: -0.2,
                     fontFamily: 'SFProRounded-Semibold'}}
                  >
                    {symbol}
                  </Text>
                </View>

                {/* Balance Card */}
                <View className="px-5 mb-6">
                  <View
                    style={{
                      backgroundColor: colors.card,
                      borderRadius: 16,
                      padding: 20,
                    }}
                  >
                    <Text
                      style={{
                        color: colors.textSecondary,
                        fontSize: 14,
                        marginBottom: 8,
                        letterSpacing: -0.2,
                       fontFamily: 'SFProRounded-Semibold'}}
                    >
                      Your Balance
                    </Text>
                    <Text
                      style={{
                        color: colors.text,
                        fontSize: 32,
                        fontWeight: '700',
                        letterSpacing: -0.5,
                       fontFamily: 'SFProRounded-Semibold'}}
                    >
                      {balance.toLocaleString(undefined, { maximumFractionDigits: 4 })}
                    </Text>
                    <Text
                      style={{
                        color: colors.textSecondary,
                        fontSize: 15,
                        marginTop: 4,
                        letterSpacing: -0.2,
                       fontFamily: 'SFProRounded-Semibold'}}
                    >
                      {symbol}
                    </Text>
                  </View>
                </View>

                {/* Token Address */}
                <View className="px-5 mb-6">
                  <View
                    style={{
                      backgroundColor: colors.card,
                      borderRadius: 16,
                      padding: 16,
                    }}
                  >
                    <Text
                      style={{
                        color: colors.textSecondary,
                        fontSize: 14,
                        marginBottom: 8,
                        letterSpacing: -0.2,
                       fontFamily: 'SFProRounded-Semibold'}}
                    >
                      Token Address
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Text
                        style={{
                          color: colors.text,
                          fontSize: 15,
                          flex: 1,
                          fontFamily: 'monospace',
                          letterSpacing: -0.2,
                        }}
                      >
                        {shortenMint(mint)}
                      </Text>
                      <Pressable
                        onPress={handleCopyMint}
                        className="active:opacity-60"
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 18,
                          backgroundColor: colors.backgroundTertiary,
                          alignItems: 'center',
                          justifyContent: 'center',
                          marginLeft: 12,
                        }}
                      >
                        <Copy size={16} color={colors.textSecondary} strokeWidth={2} />
                      </Pressable>
                    </View>
                  </View>
                </View>

                {/* Action Buttons */}
                <View className="px-5 mb-6">
                  <View style={{ flexDirection: 'row', gap: 12 }}>
                    <Pressable
                      onPress={() => {
                        triggerHaptic();
                        router.push({
                          pathname: '/buy',
                          params: {
                            mint,
                            symbol,
                            name,
                            image: image || '',
                          },
                        });
                      }}
                      style={{
                        flex: 1,
                        backgroundColor: colors.primary,
                        borderRadius: 14,
                        paddingVertical: 16,
                        alignItems: 'center',
                      }}
                      className="active:opacity-80"
                    >
                      <Text
                        style={{
                          color: colors.background,
                          fontSize: 17,
                          fontWeight: '600',
                          letterSpacing: -0.4,
                         fontFamily: 'SFProRounded-Semibold'}}
                      >
                        Buy
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        triggerHaptic();
                        router.push({
                          pathname: '/buy',
                          params: {
                            mint,
                            symbol,
                            name,
                            image: image || '',
                          },
                        });
                      }}
                      style={{
                        flex: 1,
                        backgroundColor: colors.card,
                        borderRadius: 14,
                        paddingVertical: 16,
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
                        Sell
                      </Text>
                    </Pressable>
                  </View>
                </View>

                <View className="h-24" />
              </ScrollView>
            </SafeAreaView>
          </View>
        </Animated.View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}
