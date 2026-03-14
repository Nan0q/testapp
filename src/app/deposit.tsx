import { View, Text, Pressable, Dimensions, Modal, Linking, Alert } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { QrCode, ChevronDown, Delete, Zap, ChevronRight, Check } from 'lucide-react-native';
import { router } from 'expo-router';
import { useState } from 'react';
import * as Haptics from 'expo-haptics';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  runOnJS,
  interpolate,
  Extrapolation,
} from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { SOL_PRICE_USD } from '@/lib/pumpportal';
import { useTheme } from '@/lib/theme-store';
import { useMainWallet, shortenAddress } from '@/lib/wallet-store';

const { height: SCREEN_HEIGHT, width: SCREEN_WIDTH } = Dimensions.get('window');
const SLIDE_THRESHOLD = SCREEN_WIDTH - 120;

const triggerHaptic = () => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
};

type PaymentMethod = 'moonpay' | 'phantom' | 'crypto';

const paymentMethods: { id: PaymentMethod; name: string; instant: boolean }[] = [
  { id: 'moonpay', name: 'MoonPay', instant: true },
  { id: 'phantom', name: 'Phantom Wallet', instant: true },
  { id: 'crypto', name: 'Crypto Transfer', instant: true },
];

const presetAmounts = ['$50', '$100', '$250', '$500', '$1000'];

// Deep link URLs for apps and web fallbacks
const MOONPAY_APP_URL = 'moonpay://'; // MoonPay app deep link
const MOONPAY_WEB_URL = 'https://www.moonpay.com/buy/sol';
const PHANTOM_APP_URL = 'phantom://'; // Phantom app deep link
const PHANTOM_WEB_URL = 'https://phantom.com/';

export default function DepositScreen() {
  const { colors } = useTheme();
  const mainWallet = useMainWallet();
  const [amount, setAmount] = useState('0');
  const [selectedPayment, setSelectedPayment] = useState<PaymentMethod>('moonpay');
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const translateY = useSharedValue(0);
  const sliderX = useSharedValue(0);

  const walletBalance = mainWallet?.balance || 0;
  const walletAddress = mainWallet ? shortenAddress(mainWallet.publicKey) : 'No wallet';
  const fullWalletAddress = mainWallet?.publicKey || '';

  const handleNumberPress = (num: string) => {
    triggerHaptic();
    if (amount === '0' && num !== '.') {
      setAmount(num);
    } else if (num === '.' && amount.includes('.')) {
      return;
    } else {
      setAmount(prev => prev + num);
    }
  };

  const handleDelete = () => {
    triggerHaptic();
    if (amount.length === 1) {
      setAmount('0');
    } else {
      setAmount(prev => prev.slice(0, -1));
    }
  };

  const handlePresetAmount = (preset: string) => {
    triggerHaptic();
    const numValue = preset.replace('$', '');
    setAmount(numValue);
  };

  // Try to open app, fallback to web
  const openWithFallback = async (appUrl: string, webUrl: string) => {
    try {
      const canOpenApp = await Linking.canOpenURL(appUrl);
      if (canOpenApp) {
        await Linking.openURL(appUrl);
      } else {
        await Linking.openURL(webUrl);
      }
    } catch (error) {
      // Fallback to web if anything fails
      try {
        await Linking.openURL(webUrl);
      } catch {
        Alert.alert('Error', 'Could not open the payment provider');
      }
    }
  };

  const handleContinue = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);

    const usdAmount = parseFloat(amount) || 0;
    console.log('Deposit:', usdAmount, 'USD via', selectedPayment, 'to wallet:', fullWalletAddress);

    if (selectedPayment === 'moonpay') {
      // MoonPay - try app first, then web
      // MoonPay web URL can include parameters for pre-filling
      const moonpayWebWithParams = `https://www.moonpay.com/buy/sol?walletAddress=${fullWalletAddress}&baseCurrencyAmount=${usdAmount}`;
      await openWithFallback(MOONPAY_APP_URL, moonpayWebWithParams);
    } else if (selectedPayment === 'phantom') {
      // Phantom - try app first, then web
      // Phantom deep link for browsing/deposit
      const phantomAppDeepLink = `phantom://browse`;
      await openWithFallback(phantomAppDeepLink, PHANTOM_WEB_URL);
    }

    router.back();
  };

  const selectPayment = (method: PaymentMethod) => {
    triggerHaptic();
    if (method === 'crypto') {
      setShowPaymentModal(false);
      router.push('/receive');
      return;
    }
    setSelectedPayment(method);
    setShowPaymentModal(false);
  };

  // Calculate SOL equivalent using real price
  const usdValue = parseFloat(amount) || 0;
  const solValue = usdValue / SOL_PRICE_USD;
  const hasAmount = usdValue > 0;

  const currentPayment = paymentMethods.find(p => p.id === selectedPayment)!;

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

  const sliderGesture = Gesture.Pan()
    .enabled(hasAmount)
    .onUpdate((event) => {
      const newX = Math.max(0, Math.min(event.translationX, SLIDE_THRESHOLD));
      sliderX.value = newX;
    })
    .onEnd(() => {
      if (sliderX.value >= SLIDE_THRESHOLD * 0.9) {
        sliderX.value = withSpring(SLIDE_THRESHOLD, { damping: 15 }, () => {
          runOnJS(handleContinue)();
        });
      } else {
        sliderX.value = withSpring(0, { damping: 15 });
      }
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateY.value, [0, SCREEN_HEIGHT * 0.5], [1, 0]),
  }));

  const sliderStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: sliderX.value }],
  }));

  const sliderTextOpacity = useAnimatedStyle(() => ({
    opacity: interpolate(sliderX.value, [0, SLIDE_THRESHOLD * 0.5], [1, 0], Extrapolation.CLAMP),
  }));

  // Payment method icon component
  const PaymentIcon = ({ method, size = 24 }: { method: PaymentMethod; size?: number }) => {
    if (method === 'moonpay') {
      return (
        <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#7B3FE4', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          <Image
            source={require('@/../assets/images/moonpay-logo.jpg')}
            style={{ width: size, height: size }}
            contentFit="cover"
          />
        </View>
      );
    } else if (method === 'phantom') {
      return (
        <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#AB9FF2', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          <Image
            source={require('@/../assets/images/phantom-logo.png')}
            style={{ width: size, height: size }}
            contentFit="cover"
          />
        </View>
      );
    } else {
      return <QrCode size={size} color={colors.text} strokeWidth={1.5} />;
    }
  };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* Semi-transparent backdrop */}
      <Animated.View
        style={[
          {
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.5)'
          },
          backdropStyle
        ]}
      />

      <GestureDetector gesture={dismissGesture}>
        <Animated.View style={[{ flex: 1, marginTop: 60 }, animatedStyle]}>
          <View style={{
            flex: 1,
            backgroundColor: colors.background,
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            overflow: 'hidden',
          }}>
            <SafeAreaView className="flex-1" edges={['bottom']}>
              {/* Header */}
              <View style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                paddingVertical: 16,
                paddingHorizontal: 20,
              }}>
                {/* Drag indicator */}
                <View style={{
                  position: 'absolute',
                  top: 8,
                  width: 36,
                  height: 5,
                  borderRadius: 2.5,
                  backgroundColor: colors.textTertiary
                }} />

                <Text style={{ color: colors.text, fontSize: 17, fontWeight: '600', letterSpacing: -0.4, marginTop: 8 , fontFamily: 'SFProRounded-Bold'}}>
                  Deposit
                </Text>

                <Pressable
                  className="absolute right-5 active:opacity-60"
                  style={{ padding: 4, marginTop: 8 }}
                  onPress={() => { triggerHaptic(); router.push('/receive'); }}
                >
                  <QrCode size={22} color={colors.textSecondary} strokeWidth={1.5} />
                </Pressable>
              </View>

              {/* Amount Display - Token style */}
              <View className="flex-1 items-center justify-center">
                <Text style={{
                  color: colors.text,
                  fontSize: 64,
                  fontWeight: '700',
                  letterSpacing: -2,
                 fontFamily: 'SFProRounded-Bold'}}>
                  ${amount}
                </Text>
                <Text style={{
                  color: colors.textSecondary,
                  fontSize: 17,
                  marginTop: 8,
                  letterSpacing: -0.4,
                 fontFamily: 'SFProRounded-Semibold'}}>
                  ≈ {solValue.toFixed(4)} SOL
                </Text>
              </View>

              {/* Payment Method & Presets Card */}
              <View className="px-5">
                <View style={{
                  backgroundColor: colors.card,
                  borderRadius: 20,
                  padding: 16,
                }}>
                  {/* Payment Method Selector */}
                  <Pressable
                    onPress={() => { triggerHaptic(); setShowPaymentModal(true); }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                    className="active:opacity-70"
                  >
                    <View className="flex-row items-center">
                      <PaymentIcon method={selectedPayment} size={28} />
                      <Text style={{
                        color: colors.text,
                        fontSize: 17,
                        fontWeight: '500',
                        marginLeft: 12,
                        letterSpacing: -0.4,
                       fontFamily: 'SFProRounded-Semibold'}}>
                        {currentPayment.name}
                      </Text>
                    </View>
                    <View className="flex-row items-center">
                      {currentPayment.instant && (
                        <View style={{
                          backgroundColor: 'rgba(52, 199, 89, 0.15)',
                          borderRadius: 12,
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          flexDirection: 'row',
                          alignItems: 'center',
                        }}>
                          <Zap size={12} color={colors.primary} fill={colors.primary} strokeWidth={0} />
                          <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '600', marginLeft: 4 , fontFamily: 'SFProRounded-Semibold'}}>
                            Instant
                          </Text>
                        </View>
                      )}
                      <ChevronDown size={20} color={colors.textSecondary} strokeWidth={2} style={{ marginLeft: 8 }} />
                    </View>
                  </Pressable>

                  {/* Preset Amounts */}
                  <View style={{
                    flexDirection: 'row',
                    marginTop: 16,
                    gap: 8,
                  }}>
                    {presetAmounts.map((preset) => (
                      <Pressable
                        key={preset}
                        onPress={() => handlePresetAmount(preset)}
                        style={{
                          flex: 1,
                          backgroundColor: colors.backgroundTertiary,
                          borderRadius: 20,
                          paddingVertical: 12,
                          alignItems: 'center',
                        }}
                        className="active:opacity-70"
                      >
                        <Text style={{ color: colors.text, fontSize: 15, fontWeight: '500', letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>
                          {preset}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              </View>

              {/* Number Pad */}
              <View className="px-10 py-4">
                {[['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['.', '0', 'delete']].map((row, rowIndex) => (
                  <View key={rowIndex} className="flex-row justify-between mb-2">
                    {row.map((item) => (
                      <Pressable
                        key={item}
                        onPress={() => item === 'delete' ? handleDelete() : handleNumberPress(item)}
                        style={{
                          width: 80,
                          height: 56,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                        className="active:opacity-50"
                      >
                        {item === 'delete' ? (
                          <Delete size={28} color={colors.text} strokeWidth={1.5} />
                        ) : (
                          <Text style={{
                            color: colors.text,
                            fontSize: 32,
                            fontWeight: '400',
                           fontFamily: 'SFProRounded-Semibold'}}>
                            {item}
                          </Text>
                        )}
                      </Pressable>
                    ))}
                  </View>
                ))}
              </View>

              {/* Swipe to Continue Button */}
              <View className="px-5 pb-2">
                <View
                  style={{
                    backgroundColor: hasAmount ? '#fff' : colors.card,
                    borderRadius: 16,
                    height: 60,
                    overflow: 'hidden',
                    justifyContent: 'center',
                    opacity: hasAmount ? 1 : 0.5,
                  }}
                >
                  {/* Swipe text */}
                  <Animated.View style={[{ position: 'absolute', width: '100%', alignItems: 'center' }, sliderTextOpacity]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Text style={{
                        color: hasAmount ? '#000' : colors.textSecondary,
                        fontSize: 17,
                        fontWeight: '600',
                        letterSpacing: -0.4,
                       fontFamily: 'SFProRounded-Semibold'}}>
                        {hasAmount ? 'Swipe to continue' : 'Enter an amount'}
                      </Text>
                      {hasAmount && (
                        <ChevronRight
                          size={20}
                          color="#000"
                          strokeWidth={2}
                          style={{ marginLeft: 4 }}
                        />
                      )}
                    </View>
                  </Animated.View>

                  {/* Slider thumb */}
                  {hasAmount && (
                    <GestureDetector gesture={sliderGesture}>
                      <Animated.View
                        style={[
                          {
                            position: 'absolute',
                            left: 4,
                            width: 60,
                            height: 52,
                            borderRadius: 14,
                            backgroundColor: '#000',
                            alignItems: 'center',
                            justifyContent: 'center',
                          },
                          sliderStyle
                        ]}
                      >
                        <ChevronRight size={28} color={colors.text} strokeWidth={2.5} />
                      </Animated.View>
                    </GestureDetector>
                  )}
                </View>
              </View>

              {/* Balance */}
              <View className="items-center pb-4">
                <Text style={{ color: colors.textTertiary, fontSize: 14, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>
                  {walletAddress} balance: {walletBalance.toFixed(2)} SOL
                </Text>
              </View>
            </SafeAreaView>
          </View>
        </Animated.View>
      </GestureDetector>

      {/* Payment Method Modal */}
      <Modal
        visible={showPaymentModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowPaymentModal(false)}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' }}
          onPress={() => setShowPaymentModal(false)}
        >
          <View style={{
            backgroundColor: colors.card,
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            paddingBottom: 40,
          }}>
            {/* Handle */}
            <View style={{ alignItems: 'center', paddingVertical: 12 }}>
              <View style={{ width: 36, height: 5, borderRadius: 2.5, backgroundColor: colors.textTertiary }} />
            </View>

            <Text style={{
              color: colors.text,
              fontSize: 17,
              fontWeight: '600',
              textAlign: 'center',
              marginBottom: 16,
              letterSpacing: -0.4,
             fontFamily: 'SFProRounded-Bold'}}>
              Select Payment Method
            </Text>

            {paymentMethods.map((method) => (
              <Pressable
                key={method.id}
                onPress={() => selectPayment(method.id)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 20,
                  paddingVertical: 16,
                  borderBottomWidth: 0.5,
                  borderBottomColor: colors.backgroundTertiary,
                }}
                className="active:opacity-70"
              >
                <PaymentIcon method={method.id} size={36} />
                <View style={{ flex: 1, marginLeft: 16 }}>
                  <Text style={{ color: colors.text, fontSize: 17, fontWeight: '500', letterSpacing: -0.4 , fontFamily: 'SFProRounded-Semibold'}}>
                    {method.name}
                  </Text>
                  {method.instant && (
                    <Text style={{ color: colors.primary, fontSize: 13, marginTop: 2 , fontFamily: 'SFProRounded-Semibold'}}>Instant deposit</Text>
                  )}
                </View>
                {selectedPayment === method.id && (
                  <Check size={22} color={colors.primary} strokeWidth={2.5} />
                )}
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </GestureHandlerRootView>
  );
}
