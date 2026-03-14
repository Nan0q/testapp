import { View, Text, Pressable, Dimensions, Alert, ActivityIndicator } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Settings, RefreshCw, ChevronDown, Delete, ChevronRight } from 'lucide-react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useState, useEffect } from 'react';
import { useTheme } from '@/lib/theme-store';
import { useMainWallet, useWalletStore, shortenAddress } from '@/lib/wallet-store';
import { executeSwap, getJupiterOrder, solToLamports, lamportsToSol, SOL_MINT } from '@/lib/jupiter';
import { useTransactionStore } from '@/lib/transaction-store';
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
import * as Haptics from 'expo-haptics';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const SWIPE_THRESHOLD = SCREEN_WIDTH * 0.6;
const BUTTON_WIDTH = SCREEN_WIDTH - 40;
const SLIDER_WIDTH = 60;
const SLIDE_THRESHOLD = BUTTON_WIDTH - SLIDER_WIDTH - 20;

const percentPresets = ['25%', '50%', '75%', 'MAX'];

export default function BuyScreen() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ symbol?: string; name?: string; mint?: string; image?: string }>();
  const symbol = params.symbol || 'TOKEN';
  const name = params.name || 'Token';
  const tokenMint = params.mint || '';
  const tokenImage = params.image;
  const [amount, setAmount] = useState('0');
  const [activeTab, setActiveTab] = useState<'buy' | 'sell'>('buy');
  const [isProcessing, setIsProcessing] = useState(false);

  // Get real wallet data
  const mainWallet = useMainWallet();
  const refreshBalances = useWalletStore((s) => s.refreshBalances);
  const exportPrivateKey = useWalletStore((s) => s.exportPrivateKey);
  const storeSolPrice = useWalletStore((s) => s.solPrice);
  const addTransaction = useTransactionStore((s) => s.addTransaction);
  const updateTransaction = useTransactionStore((s) => s.updateTransaction);
  const solPrice = storeSolPrice || 87; // Fallback to approximate price if not loaded
  const walletBalance = mainWallet?.balance || 0;
  const walletAddress = mainWallet?.publicKey || '';

  // Quote state for displaying estimated output
  const [estimatedOutput, setEstimatedOutput] = useState<string | null>(null);
  const [isLoadingQuote, setIsLoadingQuote] = useState(false);

  // Fetch quote when amount changes
  useEffect(() => {
    const fetchQuote = async () => {
      const solAmount = parseFloat(amount) || 0;
      if (solAmount <= 0 || !tokenMint || !walletAddress) {
        setEstimatedOutput(null);
        return;
      }

      setIsLoadingQuote(true);
      try {
        const lamports = solToLamports(solAmount);
        const order = await getJupiterOrder(
          activeTab === 'buy' ? SOL_MINT : tokenMint,
          activeTab === 'buy' ? tokenMint : SOL_MINT,
          lamports,
          walletAddress
        );
        setEstimatedOutput(order.outAmount);
      } catch (error) {
        console.log('[Buy] Quote error:', error);
        setEstimatedOutput(null);
      } finally {
        setIsLoadingQuote(false);
      }
    };

    // Debounce the quote fetch
    const timeout = setTimeout(fetchQuote, 500);
    return () => clearTimeout(timeout);
  }, [amount, tokenMint, walletAddress, activeTab]);

  // Swipe to dismiss
  const translateY = useSharedValue(0);
  const dismissGesture = Gesture.Pan()
    .onUpdate((event) => {
      if (event.translationY > 0) {
        translateY.value = event.translationY;
      }
    })
    .onEnd((event) => {
      if (event.translationY > 150) {
        translateY.value = withTiming(SCREEN_HEIGHT, { duration: 200 }, () => {
          runOnJS(router.back)();
        });
      } else {
        translateY.value = withSpring(0, { damping: 20 });
      }
    });

  const dismissStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  // Swipe to buy/sell
  const sliderX = useSharedValue(0);
  const [isSliding, setIsSliding] = useState(false);

  const handleBuy = async () => {
    if (!mainWallet || !tokenMint) {
      Alert.alert('Error', 'No wallet connected or invalid token');
      return;
    }

    const solAmount = parseFloat(amount) || 0;
    if (solAmount <= 0) {
      Alert.alert('Error', 'Please enter a valid amount');
      return;
    }

    if (solAmount > walletBalance) {
      Alert.alert('Insufficient Balance', `You only have ${walletBalance.toFixed(4)} SOL available`);
      return;
    }

    // Get private key for signing
    const privateKey = await exportPrivateKey(walletAddress);
    if (!privateKey) {
      Alert.alert('Error', 'Could not access wallet. Please re-import your wallet.');
      return;
    }

    setIsProcessing(true);

    // Add pending transaction
    const txId = addTransaction({
      type: 'buy',
      status: 'pending',
      tokenSymbol: symbol,
      tokenName: name,
      tokenMint,
      tokenImage,
      amount: 0, // Will update after swap
      amountUsd: solAmount * solPrice,
      solAmount,
      walletAddress,
    });

    try {
      console.log(`[Buy] Executing swap: ${solAmount} SOL -> ${symbol}`);
      console.log(`[Buy] Token mint: ${tokenMint}`);
      console.log(`[Buy] Wallet: ${walletAddress}`);

      const lamports = solToLamports(solAmount);

      // Execute the swap via Jupiter Ultra API
      const result = await executeSwap(
        SOL_MINT,      // input: SOL
        tokenMint,     // output: token
        lamports,
        walletAddress,
        privateKey,
        100            // 1% slippage for memecoins
      );

      console.log(`[Buy] Swap result:`, result);

      if (result.status === 'Success') {
        // Update transaction as successful
        updateTransaction(txId, {
          status: 'success',
          signature: result.signature,
          amount: Number(result.outAmount) / 1e6, // Assuming 6 decimals for pump tokens
        });

        // Wait for blockchain to confirm, then refresh balances
        setTimeout(() => {
          refreshBalances();
        }, 2000);

        // Navigate to success screen
        router.replace({
          pathname: '/swap-success',
          params: {
            amount: (solAmount * solPrice).toFixed(2),
            symbol,
            image: tokenImage || '',
            type: 'buy',
            signature: result.signature,
          },
        });
      } else {
        // Update transaction as failed
        updateTransaction(txId, { status: 'failed' });
        Alert.alert('Swap Failed', `Status: ${result.status}\n\nPlease try again.`);
      }
    } catch (error: any) {
      console.log('[Buy] Error:', error);
      // Update transaction as failed
      updateTransaction(txId, { status: 'failed' });
      Alert.alert('Swap Failed', error.message || 'Failed to execute transaction. Please try again.');
    } finally {
      setIsProcessing(false);
      sliderX.value = withSpring(0, { damping: 15 });
    }
  };

  const handleSell = async () => {
    if (!mainWallet || !tokenMint) {
      Alert.alert('Error', 'No wallet connected or invalid token');
      return;
    }

    const solAmount = parseFloat(amount) || 0;
    if (solAmount <= 0) {
      Alert.alert('Error', 'Please enter a valid amount');
      return;
    }

    // Get private key for signing
    const privateKey = await exportPrivateKey(walletAddress);
    if (!privateKey) {
      Alert.alert('Error', 'Could not access wallet. Please re-import your wallet.');
      return;
    }

    setIsProcessing(true);

    // Add pending transaction
    const txId = addTransaction({
      type: 'sell',
      status: 'pending',
      tokenSymbol: symbol,
      tokenName: name,
      tokenMint,
      tokenImage,
      amount: solAmount,
      amountUsd: 0, // Will update after swap
      solAmount: 0,
      walletAddress,
    });

    try {
      console.log(`[Sell] Executing swap: ${symbol} -> SOL`);
      console.log(`[Sell] Token mint: ${tokenMint}`);

      // For sell, we need to specify token amount in its native decimals
      // Most SPL tokens use 6 or 9 decimals - using lamports conversion as approximation
      const tokenAmount = solToLamports(solAmount);

      // Execute the swap via Jupiter Ultra API
      const result = await executeSwap(
        tokenMint,     // input: token
        SOL_MINT,      // output: SOL
        tokenAmount,
        walletAddress,
        privateKey,
        100            // 1% slippage
      );

      console.log(`[Sell] Swap result:`, result);

      if (result.status === 'Success') {
        const solReceived = lamportsToSol(result.outAmount);

        // Update transaction as successful
        updateTransaction(txId, {
          status: 'success',
          signature: result.signature,
          solAmount: solReceived,
          amountUsd: solReceived * solPrice,
        });

        // Wait for blockchain to confirm, then refresh balances
        setTimeout(() => {
          refreshBalances();
        }, 2000);

        // Navigate to success screen
        router.replace({
          pathname: '/swap-success',
          params: {
            amount: (solReceived * solPrice).toFixed(2),
            symbol,
            image: tokenImage || '',
            type: 'sell',
            signature: result.signature,
          },
        });
      } else {
        // Update transaction as failed
        updateTransaction(txId, { status: 'failed' });
        Alert.alert('Swap Failed', `Status: ${result.status}\n\nPlease try again.`);
      }
    } catch (error: any) {
      console.log('[Sell] Error:', error);
      // Update transaction as failed
      updateTransaction(txId, { status: 'failed' });
      Alert.alert('Swap Failed', error.message || 'Failed to execute transaction. Please try again.');
    } finally {
      setIsProcessing(false);
      sliderX.value = withSpring(0, { damping: 15 });
    }
  };

  const sliderGesture = Gesture.Pan()
    .onStart(() => {
      runOnJS(setIsSliding)(true);
    })
    .onUpdate((event) => {
      const newX = Math.max(0, Math.min(event.translationX, SLIDE_THRESHOLD));
      sliderX.value = newX;
    })
    .onEnd(() => {
      if (sliderX.value >= SLIDE_THRESHOLD * 0.9) {
        sliderX.value = withSpring(SLIDE_THRESHOLD, { damping: 15 }, () => {
          runOnJS(activeTab === 'buy' ? handleBuy : handleSell)();
        });
      } else {
        sliderX.value = withSpring(0, { damping: 15 });
      }
      runOnJS(setIsSliding)(false);
    });

  const sliderStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: sliderX.value }],
  }));

  const sliderTextOpacity = useAnimatedStyle(() => ({
    opacity: interpolate(sliderX.value, [0, SLIDE_THRESHOLD * 0.5], [1, 0], Extrapolation.CLAMP),
  }));

  const triggerHaptic = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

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

  const handlePresetPercent = (preset: string) => {
    triggerHaptic();
    // Calculate based on actual wallet balance
    if (preset === 'MAX') {
      // Leave small amount for gas fees
      const maxAmount = Math.max(0, walletBalance - 0.01);
      setAmount(maxAmount.toFixed(4));
    } else {
      const percent = parseInt(preset) / 100;
      const calcAmount = walletBalance * percent;
      setAmount(calcAmount.toFixed(4));
    }
  };

  // Calculate token amount using real quote or fallback
  const solValue = parseFloat(amount) || 0;
  const usdValue = solValue * solPrice;
  // Use estimated output from Jupiter quote if available
  const tokenAmount = estimatedOutput ? parseFloat(estimatedOutput) / 1e6 : solValue * 1000; // Assume 6 decimals for most tokens
  const hasAmount = solValue > 0;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <GestureDetector gesture={dismissGesture}>
        <Animated.View style={[{ flex: 1, backgroundColor: colors.background }, dismissStyle]}>
          <SafeAreaView className="flex-1" edges={['top', 'bottom']}>
            {/* Header */}
            <View style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingVertical: 16,
              paddingHorizontal: 20,
            }}>
              {/* Drag indicator */}
              <View style={{
                position: 'absolute',
                top: 8,
                left: '50%',
                marginLeft: -18,
                width: 36,
                height: 5,
                borderRadius: 2.5,
                backgroundColor: colors.textTertiary
              }} />

              {/* Settings */}
              <Pressable
                className="active:opacity-60"
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: colors.card,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Settings size={20} color={colors.textSecondary} strokeWidth={1.5} />
              </Pressable>

              {/* Buy/Sell Toggle */}
              <View style={{
                flexDirection: 'row',
                backgroundColor: colors.card,
                borderRadius: 25,
                padding: 4,
              }}>
                <Pressable
                  onPress={() => { triggerHaptic(); setActiveTab('buy'); }}
                  style={{
                    paddingHorizontal: 28,
                    paddingVertical: 10,
                    borderRadius: 22,
                    backgroundColor: activeTab === 'buy' ? colors.primary : 'transparent',
                  }}
                >
                  <Text style={{
                    color: activeTab === 'buy' ? colors.text : colors.textSecondary,
                    fontSize: 15,
                    fontWeight: '600',
                    letterSpacing: -0.2,
                   fontFamily: 'SFProRounded-Semibold'}}>
                    BUY
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => { triggerHaptic(); setActiveTab('sell'); }}
                  style={{
                    paddingHorizontal: 28,
                    paddingVertical: 10,
                    borderRadius: 22,
                    backgroundColor: activeTab === 'sell' ? colors.danger : 'transparent',
                  }}
                >
                  <Text style={{
                    color: activeTab === 'sell' ? colors.text : colors.textSecondary,
                    fontSize: 15,
                    fontWeight: '600',
                    letterSpacing: -0.2,
                   fontFamily: 'SFProRounded-Semibold'}}>
                    SELL
                  </Text>
                </Pressable>
              </View>

              {/* Refresh */}
              <Pressable
                className="active:opacity-60"
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: colors.card,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <RefreshCw size={20} color={colors.textSecondary} strokeWidth={1.5} />
              </Pressable>
            </View>

            {/* Amount Display */}
            <View className="flex-1 items-center justify-center px-8">
              {/* SOL Amount */}
              <Text style={{
                color: colors.text,
                fontSize: 64,
                fontWeight: '700',
                letterSpacing: -2,
               fontFamily: 'SFProRounded-Semibold'}}>
                {amount} SOL
              </Text>

              {/* Token Amount Pill with Image */}
              <Pressable
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: colors.backgroundTertiary,
                  borderRadius: 20,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  marginTop: 16,
                }}
                className="active:opacity-70"
              >
                {/* Token Image */}
                {tokenImage ? (
                  <Image
                    source={{ uri: tokenImage }}
                    style={{ width: 24, height: 24, borderRadius: 12, marginRight: 8 }}
                  />
                ) : (
                  <View style={{
                    width: 24,
                    height: 24,
                    borderRadius: 12,
                    backgroundColor: colors.textTertiary,
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginRight: 8,
                  }}>
                    <Text style={{ color: colors.text, fontSize: 10, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>
                      {symbol.slice(0, 2)}
                    </Text>
                  </View>
                )}
                {isLoadingQuote ? (
                  <ActivityIndicator size="small" color="#ffffff" style={{ marginRight: 6 }} />
                ) : (
                  <Text style={{ color: colors.primary, fontSize: 17, fontWeight: '600', letterSpacing: -0.4 , fontFamily: 'SFProRounded-Semibold'}}>
                    {activeTab === 'buy' ? '+' : '-'}{tokenAmount.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  </Text>
                )}
                <Text style={{ color: colors.text, fontSize: 17, fontWeight: '600', marginLeft: 6, letterSpacing: -0.4 , fontFamily: 'SFProRounded-Semibold'}}>
                  {symbol}
                </Text>
                <ChevronDown size={18} color={colors.textSecondary} strokeWidth={2} style={{ marginLeft: 4 }} />
              </Pressable>

              {/* USD Value */}
              <Text style={{
                color: colors.textTertiary,
                fontSize: 24,
                fontWeight: '500',
                marginTop: 12,
                letterSpacing: -0.5,
               fontFamily: 'SFProRounded-Semibold'}}>
                ${usdValue.toFixed(2)}
              </Text>
            </View>

            {/* Percent Presets */}
            <View style={{
              flexDirection: 'row',
              paddingHorizontal: 20,
              gap: 10,
              marginBottom: 16,
            }}>
              {percentPresets.map((preset) => (
                <Pressable
                  key={preset}
                  onPress={() => handlePresetPercent(preset)}
                  style={{
                    flex: 1,
                    backgroundColor: colors.card,
                    borderRadius: 20,
                    paddingVertical: 14,
                    alignItems: 'center',
                  }}
                  className="active:opacity-70"
                >
                  <Text style={{ color: colors.textSecondary, fontSize: 15, fontWeight: '600', letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>
                    {preset}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* Number Pad */}
            <View className="px-8 pb-2">
              {[['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['.', '0', 'delete']].map((row, rowIndex) => (
                <View key={rowIndex} className="flex-row justify-between mb-2">
                  {row.map((item) => (
                    <Pressable
                      key={item}
                      onPress={() => item === 'delete' ? handleDelete() : handleNumberPress(item)}
                      style={{
                        width: 90,
                        height: 60,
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

            {/* Swipe to Buy/Sell Button */}
            <View className="px-5 pb-2">
              <View
                style={{
                  backgroundColor: hasAmount
                    ? (activeTab === 'buy' ? '#fff' : '#ff453a')
                    : '#18171c',
                  borderRadius: 16,
                  height: 60,
                  justifyContent: 'center',
                  overflow: 'hidden',
                  opacity: hasAmount && !isProcessing ? 1 : 0.5,
                }}
              >
                {/* Swipe text */}
                <Animated.View style={[{ position: 'absolute', width: '100%', alignItems: 'center' }, sliderTextOpacity]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    {isProcessing ? (
                      <>
                        <ActivityIndicator size="small" color={activeTab === 'buy' ? '#000' : '#fff'} style={{ marginRight: 8 }} />
                        <Text style={{
                          color: activeTab === 'buy' ? '#000' : '#fff',
                          fontSize: 17,
                          fontWeight: '600',
                          letterSpacing: -0.4,
                         fontFamily: 'SFProRounded-Semibold'}}>
                          Processing...
                        </Text>
                      </>
                    ) : (
                      <>
                        <Text style={{
                          color: hasAmount
                            ? (activeTab === 'buy' ? '#000' : '#fff')
                            : '#8e8e93',
                          fontSize: 17,
                          fontWeight: '600',
                          letterSpacing: -0.4,
                         fontFamily: 'SFProRounded-Semibold'}}>
                          Swipe to {activeTab === 'buy' ? 'Buy' : 'Sell'}
                        </Text>
                        <ChevronRight
                          size={20}
                          color={hasAmount ? (activeTab === 'buy' ? '#000' : '#fff') : '#8e8e93'}
                          strokeWidth={2}
                          style={{ marginLeft: 4 }}
                        />
                      </>
                    )}
                  </View>
                </Animated.View>

                {/* Slider thumb */}
                {hasAmount && !isProcessing && (
                  <GestureDetector gesture={sliderGesture}>
                    <Animated.View
                      style={[
                        {
                          position: 'absolute',
                          left: 4,
                          width: SLIDER_WIDTH,
                          height: 52,
                          borderRadius: 14,
                          backgroundColor: activeTab === 'buy' ? '#fff' : '#ff453a',
                          alignItems: 'center',
                          justifyContent: 'center',
                        },
                        sliderStyle,
                      ]}
                    >
                      <ChevronRight size={28} color={activeTab === 'buy' ? '#000' : '#fff'} strokeWidth={2.5} />
                    </Animated.View>
                  </GestureDetector>
                )}
              </View>
            </View>

            {/* Balance */}
            <View className="items-center pb-4">
              <Text style={{ color: '#48484a', fontSize: 14, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>
                {walletAddress ? shortenAddress(walletAddress) : 'No wallet'} balance: {walletBalance.toFixed(4)} SOL
              </Text>
            </View>
          </SafeAreaView>
        </Animated.View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}
