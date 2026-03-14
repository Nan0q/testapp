import { View, Text, Pressable, TextInput, Dimensions, Alert, ActivityIndicator, Modal, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft, ChevronRight, Delete, Copy, Search, QrCode, ChevronDown, Zap, Check, X } from 'lucide-react-native';
import { router } from 'expo-router';
import { useState, useEffect } from 'react';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import { useTheme } from '@/lib/theme-store';
import { useMainWallet, useWalletStore, shortenAddress } from '@/lib/wallet-store';
import { SOL_PRICE_USD } from '@/lib/pumpportal';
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
import { Keypair, Connection, Transaction, SystemProgram, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js';
import bs58 from 'bs58';
import { CameraView, useCameraPermissions } from 'expo-camera';

const SolanaLogo = require('../../assets/images/chain-solana.jpg');

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const SLIDE_THRESHOLD = SCREEN_WIDTH - 120;

const HELIUS_RPC = 'https://mainnet.helius-rpc.com/?api-key=dbdec060-9800-47e6-b77e-482454090b02';

const triggerHaptic = () => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
};

type SendStep = 'select' | 'address' | 'amount';
type PaymentMethod = 'balance' | 'moonpay' | 'phantom';

const paymentMethods: { id: PaymentMethod; name: string; instant: boolean }[] = [
  { id: 'balance', name: 'Balance', instant: true },
  { id: 'moonpay', name: 'MoonPay', instant: true },
  { id: 'phantom', name: 'Phantom Wallet', instant: true },
];

const presetAmounts = ['$50', '$100', '$250', '$500', '$1000'];

export default function SendScreen() {
  const { colors } = useTheme();
  const mainWallet = useMainWallet();
  const exportPrivateKey = useWalletStore((s) => s.exportPrivateKey);
  const refreshBalances = useWalletStore((s) => s.refreshBalances);
  const solPrice = useWalletStore((s) => s.solPrice) || SOL_PRICE_USD;

  const [step, setStep] = useState<SendStep>('address');
  const [recipientAddress, setRecipientAddress] = useState('');
  const [amount, setAmount] = useState('0');
  const [isProcessing, setIsProcessing] = useState(false);
  const [activeTab, setActiveTab] = useState<'recents' | 'other'>('recents');
  const [selectedPayment, setSelectedPayment] = useState<PaymentMethod>('balance');
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showQRScanner, setShowQRScanner] = useState(false);
  const [hasScanned, setHasScanned] = useState(false);

  const [permission, requestPermission] = useCameraPermissions();

  const balance = mainWallet?.balance || 0;
  const walletAddress = mainWallet?.publicKey || '';

  // Swipe to dismiss
  const translateY = useSharedValue(0);
  const sliderX = useSharedValue(0);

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

  // Validate Solana address
  const validateAddress = (addr: string): boolean => {
    try {
      new PublicKey(addr);
      return true;
    } catch {
      return false;
    }
  };

  const handlePasteAddress = async () => {
    const text = await Clipboard.getStringAsync();
    if (text) {
      const trimmed = text.trim();
      setRecipientAddress(trimmed);
      triggerHaptic();
      // Auto-continue if valid
      if (validateAddress(trimmed) && trimmed !== walletAddress) {
        setTimeout(() => {
          setStep('amount');
        }, 300);
      }
    }
  };

  const handleScanQR = async () => {
    triggerHaptic();

    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        Alert.alert('Camera Permission', 'Camera access is required to scan QR codes');
        return;
      }
    }

    setHasScanned(false);
    setShowQRScanner(true);
  };

  const handleBarCodeScanned = ({ data }: { data: string }) => {
    if (hasScanned) return;
    setHasScanned(true);

    triggerHaptic();

    // Extract address from QR data (could be plain address or solana: URI)
    let address = data;
    if (data.startsWith('solana:')) {
      address = data.replace('solana:', '').split('?')[0];
    }

    if (validateAddress(address)) {
      setRecipientAddress(address);
      setShowQRScanner(false);

      if (address !== walletAddress) {
        setTimeout(() => {
          setStep('amount');
        }, 300);
      }
    } else {
      Alert.alert('Invalid QR Code', 'This QR code does not contain a valid Solana address');
      setHasScanned(false);
    }
  };

  const handleAddressSubmit = () => {
    if (!recipientAddress) return;
    if (!validateAddress(recipientAddress)) {
      Alert.alert('Invalid Address', 'Please enter a valid Solana wallet address');
      return;
    }
    if (recipientAddress === walletAddress) {
      Alert.alert('Invalid Address', 'Cannot send to your own wallet');
      return;
    }
    triggerHaptic();
    setStep('amount');
  };

  const handleBack = () => {
    triggerHaptic();
    if (step === 'amount') {
      setStep('address');
      setAmount('0');
    } else {
      router.back();
    }
  };

  // Number pad handlers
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

  // Send SOL transaction
  const handleSend = async () => {
    if (!mainWallet || !recipientAddress) {
      Alert.alert('Error', 'No wallet connected or invalid recipient');
      return;
    }

    const usdAmount = parseFloat(amount) || 0;
    const solAmount = usdAmount / solPrice;

    if (solAmount <= 0) {
      Alert.alert('Error', 'Please enter a valid amount');
      return;
    }

    // Check if user has enough balance (including fee buffer)
    const requiredBalance = solAmount + 0.001; // 0.001 SOL buffer for fees
    if (requiredBalance > balance) {
      Alert.alert(
        'Insufficient Balance',
        `You don't have enough SOL to complete this transaction.\n\nRequired: ${solAmount.toFixed(4)} SOL + fees\nAvailable: ${balance.toFixed(4)} SOL`,
        [{ text: 'OK' }]
      );
      return;
    }

    const privateKey = await exportPrivateKey(walletAddress);
    if (!privateKey) {
      Alert.alert('Error', 'Could not access wallet. Please re-import your wallet.');
      return;
    }

    setIsProcessing(true);

    try {
      console.log(`[Send] Sending ${solAmount} SOL ($${usdAmount}) to ${recipientAddress}`);

      // Create connection to Helius RPC
      const connection = new Connection(HELIUS_RPC, 'confirmed');

      // Decode private key and create keypair
      let secretKey: Uint8Array;
      if (privateKey.startsWith('[') && privateKey.endsWith(']')) {
        secretKey = new Uint8Array(JSON.parse(privateKey));
      } else {
        secretKey = bs58.decode(privateKey);
      }
      const fromKeypair = Keypair.fromSecretKey(secretKey);

      // Create transfer transaction
      const lamports = Math.floor(solAmount * LAMPORTS_PER_SOL);
      const transaction = new Transaction().add(
        SystemProgram.transfer({
          fromPubkey: fromKeypair.publicKey,
          toPubkey: new PublicKey(recipientAddress),
          lamports,
        })
      );

      // Get recent blockhash
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
      transaction.recentBlockhash = blockhash;
      transaction.feePayer = fromKeypair.publicKey;

      // Sign and send transaction
      transaction.sign(fromKeypair);
      const signature = await connection.sendRawTransaction(transaction.serialize(), {
        skipPreflight: false,
        preflightCommitment: 'confirmed',
      });

      console.log(`[Send] Transaction sent: ${signature}`);

      // Wait for confirmation
      const confirmation = await connection.confirmTransaction({
        signature,
        blockhash,
        lastValidBlockHeight,
      }, 'confirmed');

      if (confirmation.value.err) {
        throw new Error('Transaction failed to confirm');
      }

      console.log(`[Send] Transaction confirmed!`);

      // Refresh balances after a short delay
      setTimeout(() => {
        refreshBalances();
      }, 2000);

      // Navigate to success screen (same as buy confirmation)
      router.replace({
        pathname: '/swap-success',
        params: {
          amount: usdAmount.toFixed(2),
          symbol: 'SOL',
          image: '',
          type: 'send',
          signature,
        },
      });
    } catch (error: any) {
      console.log('[Send] Error:', error);

      // Check for specific error types
      let errorMessage = 'Failed to send transaction. Please try again.';
      if (error.message?.includes('insufficient funds') || error.message?.includes('Insufficient')) {
        errorMessage = 'Insufficient funds for this transaction including network fees.';
      } else if (error.message?.includes('blockhash')) {
        errorMessage = 'Transaction expired. Please try again.';
      } else if (error.message) {
        errorMessage = error.message;
      }

      Alert.alert('Send Failed', errorMessage);
    } finally {
      setIsProcessing(false);
      sliderX.value = withSpring(0, { damping: 15 });
    }
  };

  // Swipe to send slider
  const usdValue = parseFloat(amount) || 0;
  const solValue = usdValue / solPrice;
  const hasAmount = usdValue > 0;

  // Check if user has enough balance
  const hasEnoughBalance = solValue <= balance - 0.001;

  const sliderGesture = Gesture.Pan()
    .enabled(hasAmount && !isProcessing && hasEnoughBalance)
    .onUpdate((event) => {
      const newX = Math.max(0, Math.min(event.translationX, SLIDE_THRESHOLD));
      sliderX.value = newX;
    })
    .onEnd(() => {
      if (sliderX.value >= SLIDE_THRESHOLD * 0.9) {
        sliderX.value = withSpring(SLIDE_THRESHOLD, { damping: 15 }, () => {
          runOnJS(handleSend)();
        });
      } else {
        sliderX.value = withSpring(0, { damping: 15 });
      }
    });

  const sliderStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: sliderX.value }],
  }));

  const sliderTextOpacity = useAnimatedStyle(() => ({
    opacity: interpolate(sliderX.value, [0, SLIDE_THRESHOLD * 0.5], [1, 0], Extrapolation.CLAMP),
  }));

  const currentPayment = paymentMethods.find(p => p.id === selectedPayment)!;

  const selectPayment = (method: PaymentMethod) => {
    triggerHaptic();
    setSelectedPayment(method);
    setShowPaymentModal(false);
  };

  // Payment method icon component
  const PaymentIcon = ({ method, size = 24 }: { method: PaymentMethod; size?: number }) => {
    if (method === 'balance') {
      return (
        <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }}>
          <Image
            source={SolanaLogo}
            style={{ width: size, height: size }}
            contentFit="cover"
          />
        </View>
      );
    } else if (method === 'moonpay') {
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
    }
    return null;
  };

  // QR Scanner Modal
  const QRScannerModal = () => (
    <Modal
      visible={showQRScanner}
      animationType="slide"
      onRequestClose={() => setShowQRScanner(false)}
    >
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <SafeAreaView style={{ flex: 1 }}>
          {/* Header */}
          <View style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 20,
            paddingVertical: 16,
          }}>
            <Pressable
              onPress={() => { triggerHaptic(); setShowQRScanner(false); }}
              style={{ padding: 8 }}
              className="active:opacity-60"
            >
              <X size={28} color="#fff" strokeWidth={1.5} />
            </Pressable>
            <Text style={{ color: '#fff', fontSize: 17, fontWeight: '600', letterSpacing: -0.4 , fontFamily: 'SFProRounded-Bold'}}>
              Scan QR Code
            </Text>
            <View style={{ width: 44 }} />
          </View>

          {/* Camera */}
          <View style={{ flex: 1, position: 'relative' }}>
            <CameraView
              style={StyleSheet.absoluteFillObject}
              facing="back"
              barcodeScannerSettings={{
                barcodeTypes: ['qr'],
              }}
              onBarcodeScanned={hasScanned ? undefined : handleBarCodeScanned}
            />

            {/* Overlay with scan area */}
            <View style={StyleSheet.absoluteFillObject}>
              {/* Top overlay */}
              <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' }} />

              {/* Middle row */}
              <View style={{ flexDirection: 'row' }}>
                {/* Left overlay */}
                <View style={{ width: 50, backgroundColor: 'rgba(0,0,0,0.6)' }} />

                {/* Scan area */}
                <View style={{
                  flex: 1,
                  aspectRatio: 1,
                  borderWidth: 2,
                  borderColor: colors.primary,
                  borderRadius: 20,
                }} />

                {/* Right overlay */}
                <View style={{ width: 50, backgroundColor: 'rgba(0,0,0,0.6)' }} />
              </View>

              {/* Bottom overlay */}
              <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', paddingTop: 40 }}>
                <Text style={{ color: '#fff', fontSize: 15, opacity: 0.8, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>
                  Position the QR code within the frame
                </Text>
              </View>
            </View>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );

  // STEP 1: Select recipient address
  if (step === 'address') {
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
              backgroundColor: 'rgba(0,0,0,0.5)'
            },
            backdropStyle
          ]}
        />

        <GestureDetector gesture={dismissGesture}>
          <Animated.View style={[{ flex: 1, marginTop: 60 }, animatedStyle]}>
            <KeyboardAvoidingView
              style={{ flex: 1 }}
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
              keyboardVerticalOffset={0}
            >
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
                    paddingVertical: 16,
                    paddingHorizontal: 20,
                    borderBottomWidth: 0.5,
                    borderBottomColor: colors.backgroundTertiary,
                  }}>
                    <Pressable onPress={handleBack} className="active:opacity-60">
                      <ChevronLeft size={28} color={colors.text} strokeWidth={1.5} />
                    </Pressable>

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

                    <Text style={{ color: colors.text, fontSize: 17, fontWeight: '600', letterSpacing: -0.4, flex: 1, textAlign: 'center', marginRight: 28 , fontFamily: 'SFProRounded-Bold'}}>
                      Select recipient
                    </Text>
                  </View>

                  {/* Tab buttons */}
                  <View style={{ flexDirection: 'row', paddingHorizontal: 20, paddingTop: 16, gap: 10 }}>
                    <Pressable
                      onPress={() => { triggerHaptic(); setActiveTab('recents'); }}
                      style={{
                        backgroundColor: activeTab === 'recents' ? colors.primary : colors.card,
                        borderRadius: 20,
                        paddingHorizontal: 16,
                        paddingVertical: 10,
                      }}
                      className="active:opacity-80"
                    >
                      <Text style={{
                        color: activeTab === 'recents' ? colors.background : colors.text,
                        fontSize: 15,
                        fontWeight: '600',
                        letterSpacing: -0.2,
                       fontFamily: 'SFProRounded-Semibold'}}>
                        Recents
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => { triggerHaptic(); setActiveTab('other'); }}
                      style={{
                        backgroundColor: activeTab === 'other' ? colors.primary : colors.card,
                        borderRadius: 20,
                        paddingHorizontal: 16,
                        paddingVertical: 10,
                      }}
                      className="active:opacity-80"
                    >
                      <Text style={{
                        color: activeTab === 'other' ? colors.background : colors.text,
                        fontSize: 15,
                        fontWeight: '600',
                        letterSpacing: -0.2,
                       fontFamily: 'SFProRounded-Semibold'}}>
                        Other accounts
                      </Text>
                    </Pressable>
                  </View>

                  {/* Empty state */}
                <View className="flex-1 items-center justify-center">
                  <Text style={{ color: colors.text, fontSize: 17, fontWeight: '600', letterSpacing: -0.4 , fontFamily: 'SFProRounded-Semibold'}}>
                    No recent recipients
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 15, marginTop: 8, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>
                    Previous recipients will show up here.
                  </Text>
                </View>

                {/* Search bar */}
                <View className="px-5 pb-4">
                  <View style={{
                    backgroundColor: colors.card,
                    borderRadius: 12,
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 12,
                    height: 50,
                  }}>
                    <Search size={20} color={colors.textSecondary} strokeWidth={1.5} />
                    <TextInput
                      value={recipientAddress}
                      onChangeText={setRecipientAddress}
                      onSubmitEditing={handleAddressSubmit}
                      placeholder="Search username or address"
                      placeholderTextColor={colors.textSecondary}
                      style={{
                        flex: 1,
                        marginLeft: 10,
                        color: colors.text,
                        fontSize: 17,
                        letterSpacing: -0.4,
                       fontFamily: 'SFProRounded-Semibold'}}
                      autoCapitalize="none"
                      autoCorrect={false}
                      returnKeyType="go"
                    />
                  </View>

                  {/* Scan and Paste buttons */}
                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                    <Pressable
                      onPress={handleScanQR}
                      style={{
                        flex: 1,
                        backgroundColor: colors.card,
                        borderRadius: 12,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingVertical: 14,
                        gap: 8,
                      }}
                      className="active:opacity-70"
                    >
                      <QrCode size={18} color={colors.primary} strokeWidth={1.5} />
                      <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600', letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>
                        Scan
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={handlePasteAddress}
                      style={{
                        flex: 1,
                        backgroundColor: colors.card,
                        borderRadius: 12,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingVertical: 14,
                        gap: 8,
                      }}
                      className="active:opacity-70"
                    >
                      <Copy size={18} color={colors.primary} strokeWidth={1.5} />
                      <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600', letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>
                        Paste
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </SafeAreaView>
            </View>
            </KeyboardAvoidingView>
          </Animated.View>
        </GestureDetector>

        <QRScannerModal />
      </GestureHandlerRootView>
    );
  }

  // STEP 2: Enter amount (identical to deposit screen style)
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

                <Pressable
                  className="absolute left-5 active:opacity-60"
                  style={{ padding: 4, marginTop: 8 }}
                  onPress={handleBack}
                >
                  <ChevronLeft size={28} color={colors.text} strokeWidth={1.5} />
                </Pressable>

                <Text style={{ color: colors.text, fontSize: 17, fontWeight: '600', letterSpacing: -0.4, marginTop: 8 , fontFamily: 'SFProRounded-Bold'}}>
                  Send
                </Text>

                <Pressable
                  className="absolute right-5 active:opacity-60"
                  style={{ padding: 4, marginTop: 8 }}
                  onPress={handleScanQR}
                >
                  <QrCode size={22} color={colors.textSecondary} strokeWidth={1.5} />
                </Pressable>
              </View>

              {/* Amount Display */}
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

                {/* Insufficient balance warning */}
                {hasAmount && !hasEnoughBalance && (
                  <Text style={{
                    color: colors.danger,
                    fontSize: 14,
                    marginTop: 12,
                    letterSpacing: -0.2,
                   fontFamily: 'SFProRounded-Semibold'}}>
                    Insufficient balance
                  </Text>
                )}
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

              {/* Swipe to Send Button */}
              <View className="px-5 pb-2">
                <View
                  style={{
                    backgroundColor: hasAmount && hasEnoughBalance && !isProcessing ? '#fff' : colors.card,
                    borderRadius: 16,
                    height: 60,
                    overflow: 'hidden',
                    justifyContent: 'center',
                    opacity: hasAmount && hasEnoughBalance ? 1 : 0.5,
                  }}
                >
                  {/* Swipe text */}
                  <Animated.View style={[{ position: 'absolute', width: '100%', alignItems: 'center' }, sliderTextOpacity]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      {isProcessing ? (
                        <>
                          <ActivityIndicator size="small" color="#000" style={{ marginRight: 8 }} />
                          <Text style={{
                            color: '#000',
                            fontSize: 17,
                            fontWeight: '600',
                            letterSpacing: -0.4,
                           fontFamily: 'SFProRounded-Semibold'}}>
                            Sending...
                          </Text>
                        </>
                      ) : (
                        <>
                          <Text style={{
                            color: hasAmount && hasEnoughBalance ? '#000' : colors.textSecondary,
                            fontSize: 17,
                            fontWeight: '600',
                            letterSpacing: -0.4,
                           fontFamily: 'SFProRounded-Semibold'}}>
                            {!hasAmount ? 'Enter an amount' : !hasEnoughBalance ? 'Insufficient balance' : 'Swipe to send'}
                          </Text>
                          {hasAmount && hasEnoughBalance && (
                            <ChevronRight
                              size={20}
                              color="#000"
                              strokeWidth={2}
                              style={{ marginLeft: 4 }}
                            />
                          )}
                        </>
                      )}
                    </View>
                  </Animated.View>

                  {/* Slider thumb */}
                  {hasAmount && hasEnoughBalance && !isProcessing && (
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
                  {walletAddress ? shortenAddress(walletAddress) : 'No wallet'} balance: {balance.toFixed(2)} SOL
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
                    <Text style={{ color: colors.primary, fontSize: 13, marginTop: 2 , fontFamily: 'SFProRounded-Semibold'}}>
                      {method.id === 'balance' ? `${balance.toFixed(4)} SOL available` : 'Instant transfer'}
                    </Text>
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

      <QRScannerModal />
    </GestureHandlerRootView>
  );
}
