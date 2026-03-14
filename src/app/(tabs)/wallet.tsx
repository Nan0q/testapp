import { View, Text, ScrollView, Pressable, Modal, TextInput, Alert, RefreshControl, Platform, KeyboardAvoidingView } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Clock, Menu, X, Copy, Info, User, Pencil, DollarSign, ArrowUp, Send, Plus } from 'lucide-react-native';
import { useState, useEffect } from 'react';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme } from '@/lib/theme-store';
import { useAuthStore } from '@/lib/auth-store';
import { useWalletStore, useMainWallet, shortenAddress } from '@/lib/wallet-store';
import Animated, { SlideInDown, SlideOutDown, useSharedValue, useAnimatedStyle, withSpring, runOnJS } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

// Track if the popup is currently active (survives tab unmount/remount)
let _popupActive = false;
// Track if we already ran the popup check for this app session
let _popupCheckDone = false;

const triggerHaptic = () => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
};

// Action button with icon above text - matching the reference design
function ActionButton({
  Icon,
  iconEmoji,
  label,
  isPrimary = false,
  onPress,
  primaryColor,
  cardColor,
  textColor,
  backgroundColor,
}: {
  Icon?: React.ComponentType<any>;
  iconEmoji?: string;
  label: string;
  isPrimary?: boolean;
  onPress?: () => void;
  primaryColor: string;
  cardColor: string;
  textColor: string;
  backgroundColor: string;
}) {
  return (
    <Pressable
      className="flex-1 mx-1 active:opacity-70"
      onPress={() => { triggerHaptic(); onPress?.(); }}
    >
      <View
        style={{
          aspectRatio: 1,
          borderRadius: 22,
          backgroundColor: isPrimary ? '#fff' : cardColor,
          padding: 10,
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <View style={{ alignItems: 'center', marginBottom: 6 }}>
          {isPrimary && Icon ? (
            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}>
              <Icon size={16} color="#fff" strokeWidth={2.5} />
            </View>
          ) : isPrimary && iconEmoji ? (
            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 14, color: '#fff' }}>{iconEmoji}</Text>
            </View>
          ) : Icon ? (
            <Icon size={24} color="#fff" strokeWidth={1.8} />
          ) : iconEmoji ? (
            <Text style={{ fontSize: 20 }}>{iconEmoji}</Text>
          ) : null}
        </View>
        <Text style={{
          fontSize: 13,
          color: isPrimary ? '#000' : textColor,
          fontWeight: '600',
          letterSpacing: -0.3,
          fontFamily: 'SFProRounded-Semibold',
          textAlign: 'center',
        }}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

export default function WalletScreen() {
  const { colors } = useTheme();
  const mainWallet = useMainWallet();
  const refreshBalances = useWalletStore((s) => s.refreshBalances);
  const isLoading = useWalletStore((s) => s.isLoading);
  const authUser = useAuthStore((s) => s.user);
  const updateUsernameBackend = useAuthStore((s) => s.updateUsername);
  const updateProfileImage = useAuthStore((s) => s.updateProfileImage);

  // Profile setup popup — module-level _popupActive survives tab remounts
  const [showProfileSetup, setShowProfileSetup] = useState(_popupActive);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [profileImage, setProfileImage] = useState<string | null>(null);
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [carouselIndex, setCarouselIndex] = useState(0);

  // Use Xbox-style username from auth, fallback to saved profile username, then wallet address
  const walletUsername = authUser?.username || (mainWallet ? shortenAddress(mainWallet.publicKey, 4) : 'User');

  // Show profile setup popup 2s after first landing on the wallet page
  useEffect(() => {
    // Already active (survived a remount) — just make sure component state matches
    if (_popupActive) {
      setShowProfileSetup(true);
      return;
    }

    const userId = authUser?.id;
    if (!userId) return;

    // Only run the check once per app session
    if (_popupCheckDone) return;
    _popupCheckDone = true;

    let timer: ReturnType<typeof setTimeout>;

    (async () => {
      const key = `profile_popup_v4_${userId}`;
      const alreadySeen = await AsyncStorage.getItem(key);
      if (alreadySeen === 'true') return;

      // Mark seen so it never fires again (even after app restart)
      await AsyncStorage.setItem(key, 'true');

      // Show after 2s
      timer = setTimeout(() => {
        _popupActive = true;
        setShowProfileSetup(true);
      }, 2000);
    })();

    return () => clearTimeout(timer);
  }, [authUser?.id]);

  // Load saved profile data
  useEffect(() => {
    const loadProfile = async () => {
      // Username comes from auth store (backend), fallback to AsyncStorage
      if (authUser?.username) {
        setUsername(authUser.username);
      } else {
        const savedUsername = await AsyncStorage.getItem('user_profile_username');
        if (savedUsername) setUsername(savedUsername);
      }
      // Image comes from auth store (backend), fallback to AsyncStorage
      if (authUser?.image) {
        setProfileImage(authUser.image);
      } else {
        const savedImage = await AsyncStorage.getItem('user_profile_image');
        if (savedImage) setProfileImage(savedImage);
      }
      const savedBio = await AsyncStorage.getItem('user_profile_bio');
      if (savedBio) setBio(savedBio);
    };
    loadProfile();
  }, [authUser?.username, authUser?.image]);

  // Refresh balances on mount
  useEffect(() => {
    if (mainWallet) {
      refreshBalances();
    }
  }, []);

  // Carousel rotation effect
  useEffect(() => {
    const interval = setInterval(() => {
      setCarouselIndex(prev => (prev + 1) % 2);
    }, 6000);
    return () => clearInterval(interval);
  }, []);

  const handleDismissSetup = () => {
    _popupActive = false;
    _popupCheckDone = true;
    setShowProfileSetup(false);
  };

  const handleUpdateProfile = () => {
    handleDismissSetup();
    setShowEditProfile(true);
  };

  const handleSaveProfile = async () => {
    // Save username to backend
    if (username.trim()) {
      try {
        await updateUsernameBackend(username.trim());
      } catch {
        // Fallback: save locally
        await AsyncStorage.setItem('user_profile_username', username);
      }
    }
    await AsyncStorage.setItem('user_profile_bio', bio);
    if (profileImage) {
      await AsyncStorage.setItem('user_profile_image', profileImage);
      // Update the user object in auth store so it syncs everywhere
      try {
        await updateProfileImage(profileImage);
      } catch (e) {
        console.log('[Wallet] Failed to update profile image in auth store:', e);
      }
      // Also update in AsyncStorage user object for consistency
      try {
        const userJson = await AsyncStorage.getItem('user');
        if (userJson) {
          const userData = JSON.parse(userJson);
          userData.image = profileImage;
          await AsyncStorage.setItem('user', JSON.stringify(userData));
        }
      } catch (e) {
        console.log('[Wallet] Failed to update user image in AsyncStorage:', e);
      }
    }
    setShowEditProfile(false);
  };

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]) {
      const uri = result.assets[0].uri;
      setProfileImage(uri);
      // Persist immediately so it shows everywhere
      await AsyncStorage.setItem('user_profile_image', uri);
      try { await updateProfileImage(uri); } catch {}
    }
  };

  const takePhoto = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Camera permission is required to take a photo');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]) {
      const uri = result.assets[0].uri;
      setProfileImage(uri);
      // Persist immediately so it shows everywhere
      await AsyncStorage.setItem('user_profile_image', uri);
      try { await updateProfileImage(uri); } catch {}
    }
  };

  const showImageOptions = () => {
    Alert.alert(
      'Profile Photo',
      'Choose an option',
      [
        { text: 'Take Photo', onPress: takePhoto },
        { text: 'Choose from Library', onPress: pickImage },
        ...(profileImage ? [{ text: 'Remove Photo', onPress: () => setProfileImage(null), style: 'destructive' as const }] : []),
        { text: 'Cancel', style: 'cancel' },
      ]
    );
  };

  // Swipe gesture for bottom sheet
  const translateY = useSharedValue(0);

  const dismissSheet = () => {
    handleDismissSetup();
  };

  const panGesture = Gesture.Pan()
    .onUpdate((event) => {
      if (event.translationY > 0) {
        translateY.value = event.translationY;
      }
    })
    .onEnd((event) => {
      if (event.translationY > 100 || event.velocityY > 500) {
        translateY.value = withSpring(500, { damping: 20 });
        runOnJS(dismissSheet)();
      } else {
        translateY.value = withSpring(0, { damping: 20 });
      }
    });

  const animatedSheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  // Reset translateY when modal opens
  useEffect(() => {
    if (showProfileSetup) {
      translateY.value = 0;
    }
  }, [showProfileSetup]);

  const handleCopyAddress = async () => {
    if (mainWallet) {
      await Clipboard.setStringAsync(mainWallet.publicKey);
      triggerHaptic();
    }
  };

  // Display username: local edit state > auth username > wallet address
  const displayUsername = username || authUser?.username || walletUsername;

  // Calculate total balance in USD
  const totalBalanceUsd = mainWallet?.balanceUsd || 0;
  const tokenHoldings = mainWallet?.tokens || [];

  // Debug logging
  console.log(`[WalletUI] mainWallet exists: ${!!mainWallet}`);
  console.log(`[WalletUI] tokens count: ${tokenHoldings.length}`);
  console.log(`[WalletUI] SOL balance: ${mainWallet?.balance}`);
  if (tokenHoldings.length > 0) {
    console.log(`[WalletUI] First token: ${tokenHoldings[0]?.symbol}`);
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaView className="flex-1" edges={['top']}>
        {/* Header */}
        <View className="px-5 pt-2 pb-4">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center">
              {profileImage ? (
                <Image
                  source={{ uri: profileImage }}
                  style={{ width: 44, height: 44, borderRadius: 22 }}
                  cachePolicy="memory-disk"
                />
              ) : (
                <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' }}>
                  <User size={24} color={colors.textSecondary} strokeWidth={1.5} />
                </View>
              )}
              <View className="ml-3">
                <View className="flex-row items-center">
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 17, letterSpacing: -0.4 , fontFamily: 'SFProRounded-Bold'}}>
                    @{displayUsername}
                  </Text>
                  <Image source={require('../../../assets/images/checkmark.png')} style={{ width: 18, height: 18, marginLeft: 6 }} contentFit="contain" />
                </View>
                <View className="flex-row items-center mt-0.5">
                  <Text style={{ color: colors.textSecondary, fontSize: 12, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>
                    {mainWallet ? shortenAddress(mainWallet.publicKey) : 'No wallet'}
                  </Text>
                  {mainWallet && (
                    <Pressable className="ml-1.5 active:opacity-60" onPress={handleCopyAddress}>
                      <Copy size={11} color={colors.textSecondary} strokeWidth={1.5} />
                    </Pressable>
                  )}
                </View>
              </View>
            </View>
            <View className="flex-row items-center">
              <Pressable
                className="w-10 h-10 rounded-full items-center justify-center active:opacity-60"
                onPress={() => { triggerHaptic(); router.push('/transactions'); }}
              >
                <Clock size={22} color={colors.text} strokeWidth={1.5} />
              </Pressable>
              <Pressable
                className="w-10 h-10 rounded-full items-center justify-center active:opacity-60"
                onPress={() => { triggerHaptic(); router.push('/(tabs)/profile'); }}
              >
                <Menu size={22} color={colors.text} strokeWidth={1.5} />
              </Pressable>
            </View>
          </View>
        </View>

        <ScrollView
          className="flex-1"
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isLoading}
              onRefresh={refreshBalances}
              tintColor={colors.primary}
            />
          }
        >
          {/* Balance */}
          <View className="items-center py-8">
            <Text style={{ color: colors.text, fontSize: 48, fontWeight: '700', letterSpacing: -1 , fontFamily: 'SFProRounded-Bold'}}>
              ${totalBalanceUsd.toFixed(2)}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 15, marginTop: 4, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>
              {mainWallet ? mainWallet.balance.toFixed(4) : '0.0000'} SOL
            </Text>
          </View>

          {/* Action Buttons - Square cards with icon above text */}
          <View className="flex-row px-3 mb-8">
            <ActionButton
              Icon={DollarSign}
              label="Deposit"
              isPrimary
              onPress={() => router.push('/deposit')}
              primaryColor={colors.primary}
              cardColor={colors.card}
              textColor={colors.text}
              backgroundColor={colors.background}
            />
            <ActionButton
              Icon={ArrowUp}
              label="Receive"
              onPress={() => router.push('/receive')}
              primaryColor={colors.primary}
              cardColor={colors.card}
              textColor={colors.text}
              backgroundColor={colors.background}
            />
            <ActionButton
              Icon={Send}
              label="Send"
              onPress={() => router.push('/send')}
              primaryColor={colors.primary}
              cardColor={colors.card}
              textColor={colors.text}
              backgroundColor={colors.background}
            />
            <ActionButton
              Icon={Plus}
              label="Create"
              onPress={() => router.push('/(tabs)/create')}
              primaryColor={colors.primary}
              cardColor={colors.card}
              textColor={colors.text}
              backgroundColor={colors.background}
            />
          </View>

          {/* Tutorial Banner */}
          <View className="mx-5 mb-3">
            <Pressable
              onPress={triggerHaptic}
              style={{ borderRadius: 14, overflow: 'hidden' }}
            >
              <Image
                source={{ uri: carouselIndex === 0
                  ? 'https://kvzwukjcvwcopmtqkiih.supabase.co/storage/v1/object/public/Burst%20Medals%20+%20Banner/Untitled%20design%20(38).png'
                  : 'https://kvzwukjcvwcopmtqkiih.supabase.co/storage/v1/object/public/Burst%20Medals%20+%20Banner/Untitled%20design%20(37).png'
                }}
                style={{ width: '100%', height: 90 }}
                contentFit="contain"
              />
            </Pressable>
            <View className="flex-row justify-center mt-1 gap-2">
              <View style={{ width: carouselIndex === 0 ? 16 : 8, height: 2, backgroundColor: '#fff', borderRadius: 1 }} />
              <View style={{ width: carouselIndex === 1 ? 16 : 8, height: 2, backgroundColor: colors.textTertiary, borderRadius: 1 }} />
            </View>
          </View>

          {/* Connect X Account Section */}
          <View className="mx-5 mb-6">
            <Pressable
              style={{
                backgroundColor: '#231c4b',
                borderRadius: 14,
                padding: 12,
                flexDirection: 'row',
                alignItems: 'center',
                borderWidth: 1.5,
                borderColor: '#5f6bce',
              }}
              className="active:opacity-70"
              onPress={triggerHaptic}
            >
              <View
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 8,
                  backgroundColor: '#000',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginRight: 12,
                }}
              >
                <Text style={{ color: '#fff', fontSize: 22, fontWeight: '700' }}>𝕏</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#fff', fontWeight: '600', fontSize: 15, letterSpacing: -0.3, fontFamily: 'SFProRounded-Semibold' }}>
                  Connect your X account
                </Text>
                <Text style={{ color: '#B8C5E8', fontSize: 12, marginTop: 1, letterSpacing: -0.2, fontFamily: 'SFProRounded-Semibold' }}>
                  Claim your username and find friends
                </Text>
              </View>
              <View style={{ marginLeft: 8 }}>
                <Text style={{ color: '#fff', fontSize: 20 }}>→</Text>
              </View>
            </Pressable>
          </View>

          {/* Creator Rewards - Condensed */}
          <View className="px-5 mb-6">
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 22, marginBottom: 12, letterSpacing: -0.5 , fontFamily: 'SFProRounded-Bold'}}>Creator Rewards</Text>

            <View style={{ backgroundColor: colors.card, borderRadius: 16, padding: 16, alignItems: 'center' }}>
              <Text style={{ color: colors.text, fontWeight: '600', fontSize: 16, marginBottom: 4, letterSpacing: -0.3 , fontFamily: 'SFProRounded-Semibold'}}>
                Create a coin and earn
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 13, textAlign: 'center', marginBottom: 14, letterSpacing: -0.2, fontFamily: 'SFProRounded-Semibold'}}>
                Launch a coin in seconds and start earning today.
              </Text>
              <Pressable
                style={{
                  backgroundColor: '#fff',
                  borderRadius: 24,
                  paddingHorizontal: 28,
                  paddingVertical: 12,
                  width: '100%',
                  alignItems: 'center',
                }}
                className="active:opacity-80"
                onPress={() => { triggerHaptic(); router.push('/(tabs)/create'); }}
              >
                <Text style={{ color: colors.background, fontWeight: '600', fontSize: 15, letterSpacing: -0.3 , fontFamily: 'SFProRounded-Bold'}}>Create a coin</Text>
              </Pressable>
            </View>
          </View>

          {/* Coins Section */}
          <View className="px-5">
            <View className="flex-row items-center mb-4">
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 22, letterSpacing: -0.5 , fontFamily: 'SFProRounded-Bold'}}>Coins</Text>
              <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: colors.backgroundTertiary, alignItems: 'center', justifyContent: 'center', marginLeft: 8 }}>
                <Info size={10} color={colors.textSecondary} strokeWidth={2} />
              </View>
            </View>

            {/* Token List or Empty State */}
            {tokenHoldings.length === 0 ? (
              <View style={{ backgroundColor: colors.card, borderRadius: 14, padding: 32, alignItems: 'center' }}>
                <Text style={{ color: colors.textSecondary, fontSize: 17, letterSpacing: -0.4 , fontFamily: 'SFProRounded-Semibold'}}>No coins yet</Text>
              </View>
            ) : (
              <View style={{ backgroundColor: colors.card, borderRadius: 14, overflow: 'hidden' }}>
                {tokenHoldings.map((token, index) => (
                  <Pressable
                    key={token.mint}
                    onPress={() => {
                      triggerHaptic();
                      router.push(`/token/${token.mint}`);
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      padding: 14,
                      borderBottomWidth: index < tokenHoldings.length - 1 ? 0.5 : 0,
                      borderBottomColor: colors.border,
                    }}
                    className="active:opacity-70"
                  >
                    {token.logoUri ? (
                      <Image
                        source={{ uri: token.logoUri }}
                        style={{ width: 40, height: 40, borderRadius: 20 }}
                        cachePolicy="memory-disk"
                        transition={100}
                      />
                    ) : (
                      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.backgroundTertiary, alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ color: colors.text, fontWeight: '600', fontSize: 14 , fontFamily: 'SFProRounded-Semibold'}}>
                          {token.symbol.slice(0, 2).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600', letterSpacing: -0.3 , fontFamily: 'SFProRounded-Semibold'}}>
                        {token.symbol}
                      </Text>
                      <Text style={{ color: colors.textSecondary, fontSize: 14, marginTop: 2 , fontFamily: 'SFProRounded-Semibold'}}>
                        {token.name}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600', letterSpacing: -0.3 , fontFamily: 'SFProRounded-Semibold'}}>
                        {token.balance.toLocaleString(undefined, { maximumFractionDigits: 4 })}
                      </Text>
                      {token.usdValue > 0 && (
                        <Text style={{ color: colors.textSecondary, fontSize: 14, marginTop: 2 , fontFamily: 'SFProRounded-Semibold'}}>
                          ${token.usdValue.toFixed(2)}
                        </Text>
                      )}
                    </View>
                  </Pressable>
                ))}
              </View>
            )}
          </View>

          <View className="h-24" />
        </ScrollView>
      </SafeAreaView>

      {/* Profile Setup Popup - Inline Bottom Sheet (no Modal) */}
      {showProfileSetup && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 50 }} pointerEvents="box-none">
          {/* Bottom Sheet */}
          <GestureDetector gesture={panGesture}>
            <Animated.View
              entering={SlideInDown.springify().damping(20)}
              exiting={SlideOutDown}
              style={[
                {
                  position: 'absolute',
                  bottom: 0,
                  left: 0,
                  right: 0,
                  backgroundColor: colors.card,
                  borderTopLeftRadius: 24,
                  borderTopRightRadius: 24,
                  paddingBottom: 40,
                },
                animatedSheetStyle,
              ]}
            >
              {/* Handle bar */}
              <View style={{ alignItems: 'center', paddingTop: 12, paddingBottom: 8 }}>
                <View style={{ width: 36, height: 5, borderRadius: 3, backgroundColor: colors.border }} />
              </View>

              {/* Close button */}
              <Pressable
                onPress={handleDismissSetup}
                style={{ position: 'absolute', top: 16, right: 16, padding: 8, zIndex: 10 }}
                className="active:opacity-60"
              >
                <X size={24} color={colors.textSecondary} strokeWidth={1.5} />
              </Pressable>

              {/* Content */}
              <View style={{ alignItems: 'center', paddingHorizontal: 24, paddingTop: 16 }}>
                {/* Avatar */}
                {profileImage ? (
                  <Image
                    source={{ uri: profileImage }}
                    style={{
                      width: 100,
                      height: 100,
                      borderRadius: 50,
                      marginBottom: 16,
                    }}
                    cachePolicy="memory-disk"
                  />
                ) : (
                  <View style={{
                    width: 100,
                    height: 100,
                    borderRadius: 50,
                    backgroundColor: colors.backgroundTertiary,
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: 16,
                  }}>
                    <User size={50} color={colors.textSecondary} strokeWidth={1.5} />
                  </View>
                )}

                {/* Username with pfp */}
                <View style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: colors.backgroundTertiary,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 20,
                  marginBottom: 24,
                }}>
                  {profileImage ? (
                    <Image
                      source={{ uri: profileImage }}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 12,
                        marginRight: 8,
                      }}
                      cachePolicy="memory-disk"
                    />
                  ) : (
                    <View style={{
                      width: 24,
                      height: 24,
                      borderRadius: 12,
                      backgroundColor: colors.card,
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginRight: 8,
                    }}>
                      <User size={14} color={colors.textSecondary} strokeWidth={1.5} />
                    </View>
                  )}
                  <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600', letterSpacing: -0.3 , fontFamily: 'SFProRounded-Semibold'}}>
                    @{displayUsername}
                  </Text>
                  <Image source={require('../../../assets/images/checkmark.png')} style={{ width: 16, height: 16, marginLeft: 6 }} contentFit="contain" />
                </View>

                {/* Title */}
                <Text style={{
                  color: colors.text,
                  fontSize: 24,
                  fontWeight: '700',
                  marginBottom: 8,
                  letterSpacing: -0.5,
                 fontFamily: 'SFProRounded-Bold'}}>
                  New you, who dis?
                </Text>

                {/* Subtitle */}
                <Text style={{
                  color: colors.textSecondary,
                  fontSize: 16,
                  textAlign: 'center',
                  marginBottom: 32,
                  lineHeight: 22,
                  letterSpacing: -0.2,
                  paddingHorizontal: 16,
                 fontFamily: 'SFProRounded-Semibold'}}>
                  We cooked up a unique username and avatar just for you. Keep it or upload your own.
                </Text>

                {/* Update Profile Button */}
                <Pressable
                  onPress={handleUpdateProfile}
                  style={{
                    backgroundColor: '#ffffff',
                    borderRadius: 16,
                    paddingVertical: 18,
                    width: '100%',
                    alignItems: 'center',
                  }}
                  className="active:opacity-80"
                >
                  <Text style={{ color: colors.background, fontSize: 17, fontWeight: '600', letterSpacing: -0.4 , fontFamily: 'SFProRounded-Bold'}}>
                    Update profile
                  </Text>
                </Pressable>
              </View>
            </Animated.View>
          </GestureDetector>
        </View>
      )}

      {/* Edit Profile Modal */}
      <Modal
        visible={showEditProfile}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowEditProfile(false)}
      >
        <View style={{ flex: 1, backgroundColor: colors.background }}>
          <SafeAreaView style={{ flex: 1 }}>
            {/* Header */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 0.5, borderBottomColor: colors.border }}>
              <Pressable onPress={() => setShowEditProfile(false)} className="active:opacity-60">
                <Text style={{ color: colors.primary, fontSize: 17, letterSpacing: -0.4 , fontFamily: 'SFProRounded-Semibold'}}>Cancel</Text>
              </Pressable>
              <Text style={{ color: colors.text, fontSize: 17, fontWeight: '600', letterSpacing: -0.4 , fontFamily: 'SFProRounded-Bold'}}>Edit Profile</Text>
              <Pressable onPress={handleSaveProfile} className="active:opacity-60">
                <Text style={{ color: colors.primary, fontSize: 17, fontWeight: '600', letterSpacing: -0.4 , fontFamily: 'SFProRounded-Bold'}}>Done</Text>
              </Pressable>
            </View>

            <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
              <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
                {/* Profile Image */}
                <View style={{ alignItems: 'center', paddingVertical: 32 }}>
                  <Pressable onPress={showImageOptions} className="active:opacity-80">
                    <View style={{ width: 120, height: 120, borderRadius: 60, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                      {profileImage ? (
                        <Image source={{ uri: profileImage }} style={{ width: 120, height: 120 }} cachePolicy="memory-disk" />
                      ) : (
                        <User size={50} color={colors.textSecondary} strokeWidth={1.5} />
                      )}
                    </View>
                    <View style={{ position: 'absolute', bottom: 0, right: 0, width: 36, height: 36, borderRadius: 18, backgroundColor: colors.backgroundTertiary, alignItems: 'center', justifyContent: 'center' }}>
                      <Pencil size={18} color={colors.text} strokeWidth={1.5} />
                    </View>
                  </Pressable>
                </View>

                {/* Form */}
                <View style={{ paddingHorizontal: 20 }}>
                  {/* Username */}
                  <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '600', marginBottom: 8, marginLeft: 4, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>
                    USERNAME
                  </Text>
                  <TextInput
                    style={{
                      backgroundColor: colors.card,
                      borderRadius: 14,
                      paddingHorizontal: 16,
                      paddingVertical: 16,
                      color: colors.text,
                      fontSize: 17,
                      letterSpacing: -0.4,
                      marginBottom: 24,
                     fontFamily: 'SFProRounded-Semibold'}}
                    value={username}
                    onChangeText={setUsername}
                    placeholder={displayUsername}
                    placeholderTextColor={colors.textSecondary}
                  />

                  {/* Bio */}
                  <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '600', marginBottom: 8, marginLeft: 4, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>
                    BIO
                  </Text>
                  <TextInput
                    style={{
                      backgroundColor: colors.card,
                      borderRadius: 14,
                      paddingHorizontal: 16,
                      paddingVertical: 16,
                      color: colors.text,
                      fontSize: 17,
                      letterSpacing: -0.4,
                      minHeight: 100,
                      textAlignVertical: 'top',
                     fontFamily: 'SFProRounded-Semibold'}}
                    value={bio}
                    onChangeText={setBio}
                    placeholder="Tell us about yourself..."
                    placeholderTextColor={colors.textSecondary}
                    multiline
                    numberOfLines={4}
                  />
                </View>
              </ScrollView>
            </KeyboardAvoidingView>
          </SafeAreaView>
        </View>
      </Modal>
    </View>
  );
}
