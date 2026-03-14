import { View, Text, Pressable, Dimensions, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Copy, RefreshCw } from 'lucide-react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import QRCode from 'react-native-qrcode-svg';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  runOnJS,
  interpolate,
} from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { useTheme } from '@/lib/theme-store';
import { useMainWallet, useWalletStore, shortenAddress } from '@/lib/wallet-store';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

const triggerHaptic = () => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
};

export default function ReceiveScreen() {
  const { colors } = useTheme();
  const mainWallet = useMainWallet();
  const refreshBalances = useWalletStore((s) => s.refreshBalances);

  const walletAddress = mainWallet?.publicKey || '';
  const shortAddress = mainWallet ? shortenAddress(mainWallet.publicKey) : 'No wallet';
  const balance = mainWallet?.balance || 0;
  const translateY = useSharedValue(0);

  // QR code encodes the solana: URI so any Solana wallet can scan it
  const qrValue = walletAddress ? `solana:${walletAddress}` : '';

  const handleCopyAddress = async () => {
    if (walletAddress) {
      await Clipboard.setStringAsync(walletAddress);
      triggerHaptic();
      Alert.alert('Copied', 'Wallet address copied to clipboard');
    }
  };

  const handleShareAddress = async () => {
    if (walletAddress && await Sharing.isAvailableAsync()) {
      triggerHaptic();
      await Sharing.shareAsync(`solana:${walletAddress}`, {
        dialogTitle: 'Share Solana Address',
      }).catch(() => {
        // User cancelled or error
      });
    }
  };

  const handleRefresh = async () => {
    triggerHaptic();
    await refreshBalances();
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

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateY.value, [0, SCREEN_HEIGHT * 0.5], [1, 0]),
  }));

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
                borderBottomWidth: 0.5,
                borderBottomColor: colors.backgroundTertiary,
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
                  Receive
                </Text>
              </View>

              {/* QR Code Section */}
              <View className="flex-1 items-center justify-center px-8">
                {/* QR Code */}
                <View style={{
                  backgroundColor: '#FFFFFF',
                  padding: 16,
                  borderRadius: 16,
                }}>
                  {qrValue ? (
                    <QRCode
                      value={qrValue}
                      size={200}
                      backgroundColor="#FFFFFF"
                      color="#000000"
                    />
                  ) : (
                    <View style={{ width: 200, height: 200, backgroundColor: '#F0F0F0' }} />
                  )}
                </View>

                {/* Title */}
                <Text style={{
                  color: colors.text,
                  fontSize: 22,
                  fontWeight: '700',
                  marginTop: 32,
                  letterSpacing: -0.5,
                 fontFamily: 'SFProRounded-Bold'}}>
                  Solana wallet address
                </Text>

                {/* Description */}
                <Text style={{
                  color: colors.textSecondary,
                  fontSize: 15,
                  textAlign: 'center',
                  marginTop: 12,
                  lineHeight: 22,
                  letterSpacing: -0.2,
                 fontFamily: 'SFProRounded-Semibold'}}>
                  Deposit to your account by scanning this QR code using your external Solana wallet.
                </Text>

                {/* Balance */}
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 20 }}>
                  <Text style={{ color: colors.textSecondary, fontSize: 15, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>Balance: </Text>
                  <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600', letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>{balance.toFixed(4)} SOL</Text>
                  <Pressable className="ml-2 active:opacity-60" onPress={handleRefresh}>
                    <RefreshCw size={14} color={colors.textSecondary} strokeWidth={2} />
                  </Pressable>
                </View>
              </View>

              {/* Bottom Actions */}
              <View className="px-5 pb-4">
                {/* Copy Address Button */}
                <Pressable
                  onPress={handleCopyAddress}
                  style={{
                    backgroundColor: colors.text,
                    borderRadius: 50,
                    paddingVertical: 16,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  className="active:opacity-80"
                >
                  <Copy size={18} color={colors.background} strokeWidth={2} />
                  <Text style={{
                    color: colors.background,
                    fontSize: 17,
                    fontWeight: '600',
                    marginLeft: 8,
                    letterSpacing: -0.4,
                   fontFamily: 'SFProRounded-Bold'}}>
                    {shortAddress}
                  </Text>
                </Pressable>

                {/* Share Address Link */}
                <Pressable className="mt-4 active:opacity-60" onPress={handleShareAddress}>
                  <Text style={{
                    color: colors.text,
                    fontSize: 17,
                    fontWeight: '600',
                    textAlign: 'center',
                    letterSpacing: -0.4,
                   fontFamily: 'SFProRounded-Semibold'}}>
                    Share address
                  </Text>
                </Pressable>
              </View>
            </SafeAreaView>
          </View>
        </Animated.View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}
