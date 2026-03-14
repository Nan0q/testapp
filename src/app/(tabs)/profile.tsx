import { useState, useEffect, useMemo } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, Switch, Alert, Linking, Modal, ActivityIndicator, Platform, KeyboardAvoidingView } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ChevronLeft,
  ChevronRight,
  Pencil,
  Palette,
  Bell,
  SlidersHorizontal,
  Languages,
  Settings,
  Scale,
  FileText,
  LogOut,
  Copy,
  Check,
  User,
  Clock,
  ExternalLink,
  Wallet,
  Download,
  X,
  ArrowUpRight,
  ArrowDownLeft,
  Star,
  Trash2,
  Shield,
  CreditCard,
  Bug,
  HelpCircle,
} from 'lucide-react-native';
import { router } from 'expo-router';
import { useAuth as useClerkAuth } from '@clerk/expo';
import { useAuthStore } from '@/lib/auth-store';
import { useThemeStore, useTheme, ThemeMode } from '@/lib/theme-store';
import { useLanguageStore, useTranslation, languageNames, LanguageCode } from '@/lib/language-store';
import { useWalletStore, shortenAddress } from '@/lib/wallet-store';
import { useTransactionStore, Transaction } from '@/lib/transaction-store';
import { useFavoritesStore, useFavorites, FavoriteCoin } from '@/lib/favorites-store';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  runOnJS,
} from 'react-native-reanimated';
import { Dimensions } from 'react-native';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

// SettingsScreen extracted OUTSIDE ProfileScreen to prevent re-creation on parent re-renders
function SettingsScreen({ visible, onClose, title, children }: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  const translateX = useSharedValue(visible ? 0 : SCREEN_WIDTH);

  useEffect(() => {
    if (visible) {
      translateX.value = withTiming(0, { duration: 300 });
    } else {
      translateX.value = withTiming(SCREEN_WIDTH, { duration: 300 });
    }
  }, [visible]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const handleClose = () => {
    translateX.value = withTiming(SCREEN_WIDTH, { duration: 300 }, () => {
      runOnJS(onClose)();
    });
  };

  if (!visible) return null;

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: colors.background,
          zIndex: 100,
        },
        animatedStyle,
      ]}
    >
      <SafeAreaView className="flex-1" edges={['top']}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12 }}>
          <Pressable onPress={handleClose} className="active:opacity-60" style={{ marginRight: 16 }}>
            <ChevronLeft size={28} color={colors.text} strokeWidth={1.5} />
          </Pressable>
          <Text style={{ color: colors.text, fontSize: 17, fontWeight: '600', letterSpacing: -0.4, fontFamily: 'SFProRounded-Bold' }}>{title}</Text>
        </View>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {children}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Animated.View>
  );
}

export default function ProfileScreen() {
  const signOut = useAuthStore((s) => s.signOut);
  const user = useAuthStore((s) => s.user);
  const updateUsername = useAuthStore((s) => s.updateUsername);
  const updateProfileImage = useAuthStore((s) => s.updateProfileImage);
  const { colors } = useTheme();
  const themeMode = useThemeStore((s) => s.mode);
  const setThemeMode = useThemeStore((s) => s.setMode);
  const { t, language: currentLanguage } = useTranslation();
  const setLanguage = useLanguageStore((s) => s.setLanguage);

  // Screen states
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [showWallet, setShowWallet] = useState(false);
  const [showAppearance, setShowAppearance] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showLanguage, setShowLanguage] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showLegal, setShowLegal] = useState(false);
  const [showEditUsername, setShowEditUsername] = useState(false);
  const [showEditBio, setShowEditBio] = useState(false);
  const [showImportWallet, setShowImportWallet] = useState(false);
  const [showFavorites, setShowFavorites] = useState(false);
  const [privateKeyInput, setPrivateKeyInput] = useState('');
  const [importError, setImportError] = useState('');
  const [isImporting, setIsImporting] = useState(false);

  // Favorites store
  const favorites = useFavorites();
  const removeFavorite = useFavoritesStore((s) => s.removeFavorite);

  // Wallet store
  const walletsRaw = useWalletStore((s) => s.wallets);
  const addWallet = useWalletStore((s) => s.addWallet);
  const refreshBalances = useWalletStore((s) => s.refreshBalances);
  const exportPrivateKey = useWalletStore((s) => s.exportPrivateKey);
  const isWalletLoading = useWalletStore((s) => s.isLoading);

  // Dedupe wallets by publicKey to prevent duplicates
  const wallets = useMemo(() => {
    const seen = new Set<string>();
    return walletsRaw.filter((wallet) => {
      if (seen.has(wallet.publicKey)) {
        return false;
      }
      seen.add(wallet.publicKey);
      return true;
    });
  }, [walletsRaw]);

  // Refresh balances when wallet screen opens
  useEffect(() => {
    if (showWallet && wallets.length > 0) {
      refreshBalances();
    }
  }, [showWallet]);

  // Settings states
  const [slippage, setSlippage] = useState('1');
  const [priorityFee, setPriorityFee] = useState('auto');
  const [username, setUsername] = useState(() => {
    return user?.username || 'User';
  });
  const [bio, setBio] = useState('');
  const [profileImage, setProfileImage] = useState<string | null>(() => {
    return user?.image || null;
  });

  // Load PFP from AsyncStorage (may have been changed on wallet edit profile)
  useEffect(() => {
    const loadImage = async () => {
      const savedImage = await AsyncStorage.getItem('user_profile_image');
      if (savedImage) {
        setProfileImage(savedImage);
      }
    };
    loadImage();
  }, []);
  const [pushNotifications, setPushNotifications] = useState(false);
  const [priceAlerts, setPriceAlerts] = useState(true);
  const [tradeNotifications, setTradeNotifications] = useState(true);

  // New Settings Menu Item with circular icon background
  const SettingsMenuItem = ({ icon, title, onPress, isLast = false, isDanger = false }: {
    icon: React.ReactNode;
    title: string;
    onPress?: () => void;
    isLast?: boolean;
    isDanger?: boolean;
  }) => (
    <Pressable
      onPress={onPress}
      className="active:opacity-60"
      style={{ paddingHorizontal: 20 }}
    >
      <View style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 18,
      }}>
        <View style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          backgroundColor: colors.card,
          alignItems: 'center',
          justifyContent: 'center',
          marginRight: 14,
        }}>
          {icon}
        </View>
        <Text style={{
          flex: 1,
          fontSize: 16,
          fontWeight: '500',
          color: isDanger ? colors.danger : colors.text,
          letterSpacing: -0.3,
          fontFamily: 'SFProRounded-Semibold',
        }}>
          {title}
        </Text>
      </View>
      {!isLast && (
        <View style={{
          height: 0.5,
          backgroundColor: colors.divider,
          marginLeft: 50,
        }} />
      )}
    </Pressable>
  );

  const pickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow access to your photo library to set a profile picture.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]) {
      const uri = result.assets[0].uri;
      setProfileImage(uri);
      await AsyncStorage.setItem('user_profile_image', uri);
      try { await updateProfileImage(uri); } catch {}
    }
  };

  const takePhoto = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Please allow access to your camera to take a profile picture.');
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
      await AsyncStorage.setItem('user_profile_image', uri);
      try { await updateProfileImage(uri); } catch {}
    }
  };

  const showImageOptions = () => {
    Alert.alert(
      'Change Profile Picture',
      'Choose an option',
      [
        { text: 'Take Photo', onPress: takePhoto },
        { text: 'Choose from Library', onPress: pickImage },
        ...(profileImage ? [{ text: 'Remove Photo', onPress: () => setProfileImage(null), style: 'destructive' as const }] : []),
        { text: 'Cancel', style: 'cancel' as const },
      ]
    );
  };

  const { isLoaded: isClerkLoaded, signOut: clerkSignOut } = useClerkAuth();

  const handleLogout = async () => {
    try {
      await signOut();
    } catch (error) {
      // Ignore local sign-out errors; still attempt Clerk sign-out.
      console.error('Local sign-out error:', error);
    }

    try {
      if (isClerkLoaded && typeof clerkSignOut === 'function') {
        await clerkSignOut();
      }
    } catch (error) {
      // Ignore Clerk sign-out errors; user should still be logged out locally.
      console.error('Clerk sign-out error:', error);
    }

    router.replace('/sign-in');
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      'Are you sure you want to delete your account? This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await signOut();
            router.replace('/sign-in');
          },
        },
      ]
    );
  };

  const handleFAQs = () => {
    Linking.openURL('https://burst.app/faqs');
  };

  const handleOpenNotificationSettings = () => {
    Linking.openSettings();
  };

  const handleAppearanceChange = (mode: ThemeMode) => {
    setThemeMode(mode);
  };

  // Get real transactions from the store
  const transactions = useTransactionStore((s) => s.transactions);
  const mainWallet = wallets.find((w) => w.isMain);
  const walletTransactions = mainWallet
    ? transactions.filter((tx) => tx.walletAddress === mainWallet.publicKey)
    : transactions;

  // Format timestamp
  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString();
  };

  const getAppearanceLabel = (mode: ThemeMode) => {
    switch (mode) {
      case 'dark': return t.dark;
      case 'light': return 'Light';
      case 'system': return 'System';
      default: return t.dark;
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaView className="flex-1" edges={['top']}>
        {/* Header */}
        <View style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 20,
          paddingTop: 8,
          paddingBottom: 16,
          position: 'relative',
        }}>
          <Pressable
            onPress={() => router.back()}
            className="active:opacity-60"
            style={{ position: 'absolute', left: 20 }}
          >
            <ChevronLeft size={28} color={colors.text} strokeWidth={1.5} />
          </Pressable>
          <Text style={{
            color: colors.text,
            fontSize: 17,
            fontWeight: '600',
            letterSpacing: -0.4,
            fontFamily: 'SFProRounded-Bold',
          }}>
            Settings
          </Text>
        </View>

        <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
          {/* Settings Menu Items */}
          <SettingsMenuItem
            icon={<SlidersHorizontal size={18} color={colors.text} strokeWidth={1.5} />}
            title="Swap Settings"
            onPress={() => setShowSettings(true)}
          />
          <SettingsMenuItem
            icon={<Wallet size={18} color={colors.text} strokeWidth={1.5} />}
            title="My Wallets"
            onPress={() => setShowWallet(true)}
          />
          <SettingsMenuItem
            icon={<User size={18} color={colors.text} strokeWidth={1.5} />}
            title="Edit Profile"
            onPress={() => setShowEditProfile(true)}
          />
          <SettingsMenuItem
            icon={<Shield size={18} color={colors.text} strokeWidth={1.5} />}
            title="Two-Factor Authentication"
            onPress={() => Alert.alert('Coming Soon', 'Two-factor authentication will be available soon.')}
          />
          <SettingsMenuItem
            icon={<CreditCard size={18} color={colors.text} strokeWidth={1.5} />}
            title="Subscriptions"
            onPress={() => Alert.alert('Coming Soon', 'Subscriptions will be available soon.')}
          />
          <SettingsMenuItem
            icon={<Clock size={18} color={colors.text} strokeWidth={1.5} />}
            title="Transaction History"
            onPress={() => setShowHistory(true)}
          />
          <SettingsMenuItem
            icon={<Bug size={18} color={colors.text} strokeWidth={1.5} />}
            title="Report Bugs & Errors"
            onPress={() => Linking.openURL('mailto:support@burst.app?subject=Bug%20Report')}
          />
          <SettingsMenuItem
            icon={<HelpCircle size={18} color={colors.text} strokeWidth={1.5} />}
            title="I need help"
            onPress={handleFAQs}
          />
          <SettingsMenuItem
            icon={<LogOut size={18} color={colors.text} strokeWidth={1.5} />}
            title="Logout"
            onPress={handleLogout}
          />
          <SettingsMenuItem
            icon={<Trash2 size={18} color={colors.text} strokeWidth={1.5} />}
            title="Delete Account"
            onPress={handleDeleteAccount}
            isLast
          />

          <View className="h-24" />
        </ScrollView>
      </SafeAreaView>

      {/* Edit Profile Screen */}
      <SettingsScreen visible={showEditProfile} onClose={() => setShowEditProfile(false)} title="Edit Profile">
        <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
          <View style={{ alignItems: 'center', paddingVertical: 32 }}>
            <Pressable onPress={showImageOptions} className="active:opacity-80">
              <View style={{ width: 120, height: 120, borderRadius: 60, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                {profileImage ? (
                  <Image source={{ uri: profileImage }} style={{ width: 120, height: 120 }} />
                ) : (
                  <User size={50} color={colors.textSecondary} strokeWidth={1.5} />
                )}
              </View>
              <View style={{ position: 'absolute', bottom: 0, right: 0, width: 36, height: 36, borderRadius: 18, backgroundColor: colors.backgroundTertiary, alignItems: 'center', justifyContent: 'center' }}>
                <Pencil size={18} color={colors.text} strokeWidth={1.5} />
              </View>
            </Pressable>
          </View>

          <View style={{ paddingHorizontal: 20 }}>
            <View style={{ backgroundColor: colors.card, borderRadius: 16 }}>
              <Pressable
                onPress={() => setShowEditUsername(true)}
                className="flex-row items-center py-4 active:opacity-60"
                style={{ paddingHorizontal: 16 }}
              >
                <Text style={{ flex: 1, fontSize: 16, fontWeight: '400', color: colors.text, letterSpacing: -0.3, fontFamily: 'SFProRounded-Semibold' }}>
                  Username
                </Text>
                <ChevronRight size={20} color={colors.textTertiary} strokeWidth={1.5} />
              </Pressable>
              <View style={{ height: 0.5, backgroundColor: colors.divider, marginLeft: 16 }} />
              <Pressable
                onPress={() => setShowEditBio(true)}
                className="flex-row items-center py-4 active:opacity-60"
                style={{ paddingHorizontal: 16 }}
              >
                <Text style={{ flex: 1, fontSize: 16, fontWeight: '400', color: colors.text, letterSpacing: -0.3, fontFamily: 'SFProRounded-Semibold' }}>
                  Bio
                </Text>
                <Text style={{ fontSize: 16, color: colors.textSecondary, marginRight: 8, letterSpacing: -0.3, fontFamily: 'SFProRounded-Semibold' }}>
                  {bio || 'Add your bio'}
                </Text>
                <ChevronRight size={20} color={colors.textTertiary} strokeWidth={1.5} />
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </SettingsScreen>

      {/* Edit Username Screen */}
      <SettingsScreen visible={showEditUsername} onClose={() => setShowEditUsername(false)} title="Username">
        <View className="flex-1 px-5 pt-6">
          <TextInput
            style={{
              backgroundColor: colors.inputBackground,
              borderRadius: 14,
              paddingHorizontal: 16,
              paddingVertical: 16,
              color: colors.text,
              fontSize: 17,
              letterSpacing: -0.4,
              fontFamily: 'SFProRounded-Semibold',
            }}
            value={username}
            onChangeText={setUsername}
            placeholder="Enter username"
            placeholderTextColor={colors.textSecondary}
            autoFocus
          />
          <Pressable
            onPress={async () => {
              if (username.trim()) {
                try {
                  await updateUsername(username.trim());
                } catch {
                  // Save locally as fallback
                }
              }
              setShowEditUsername(false);
            }}
            style={{ backgroundColor: '#ffffff', borderRadius: 14, paddingVertical: 16, alignItems: 'center', marginTop: 24 }}
            className="active:opacity-80"
          >
            <Text style={{ color: '#000', fontWeight: '600', fontSize: 17, letterSpacing: -0.4, fontFamily: 'SFProRounded-Bold' }}>Save</Text>
          </Pressable>
        </View>
      </SettingsScreen>

      {/* Edit Bio Screen */}
      <SettingsScreen visible={showEditBio} onClose={() => setShowEditBio(false)} title="Bio">
        <View className="flex-1 px-5 pt-6">
          <TextInput
            style={{
              backgroundColor: colors.inputBackground,
              borderRadius: 14,
              paddingHorizontal: 16,
              paddingVertical: 16,
              color: colors.text,
              fontSize: 17,
              letterSpacing: -0.4,
              height: 120,
              textAlignVertical: 'top',
              fontFamily: 'SFProRounded-Semibold',
            }}
            value={bio}
            onChangeText={setBio}
            placeholder="Tell us about yourself..."
            placeholderTextColor={colors.textSecondary}
            multiline
            autoFocus
          />
          <Pressable
            onPress={() => setShowEditBio(false)}
            style={{ backgroundColor: '#ffffff', borderRadius: 14, paddingVertical: 16, alignItems: 'center', marginTop: 24 }}
            className="active:opacity-80"
          >
            <Text style={{ color: '#000', fontWeight: '600', fontSize: 17, letterSpacing: -0.4, fontFamily: 'SFProRounded-Bold' }}>Save</Text>
          </Pressable>
        </View>
      </SettingsScreen>

      {/* Wallet Screen */}
      <SettingsScreen visible={showWallet} onClose={() => setShowWallet(false)} title="My Wallets">
        <View className="flex-1">
          {/* Import Wallet Button at top */}
          <View style={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 }}>
            <Pressable
              onPress={() => setShowImportWallet(true)}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' }}
              className="active:opacity-60"
            >
              <Download size={18} color={colors.primary} strokeWidth={2} />
              <Text style={{ color: colors.primary, fontSize: 15, fontWeight: '600', marginLeft: 6, letterSpacing: -0.3, fontFamily: 'SFProRounded-Semibold' }}>Import Wallet</Text>
            </Pressable>
          </View>

          <ScrollView className="flex-1 px-5">
            {isWalletLoading && (
              <View style={{ alignItems: 'center', paddingVertical: 20 }}>
                <ActivityIndicator size="small" color="#ffffff" />
              </View>
            )}

            {wallets.length === 0 ? (
              <View style={{ alignItems: 'center', paddingVertical: 40 }}>
                <Wallet size={48} color={colors.textTertiary} strokeWidth={1.5} />
                <Text style={{ color: colors.textSecondary, fontSize: 17, marginTop: 16, letterSpacing: -0.4, fontFamily: 'SFProRounded-Semibold' }}>No wallets yet</Text>
                <Text style={{ color: colors.textTertiary, fontSize: 14, marginTop: 8, textAlign: 'center', letterSpacing: -0.2, fontFamily: 'SFProRounded-Semibold' }}>Import your Solana wallet to get started</Text>
              </View>
            ) : (
              wallets.map((wallet) => (
                <View key={wallet.publicKey} style={{ backgroundColor: colors.card, borderRadius: 12, padding: 14, marginBottom: 10 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600', letterSpacing: -0.3, fontFamily: 'SFProRounded-Semibold' }}>{shortenAddress(wallet.publicKey)}</Text>
                        {wallet.isMain && (
                          <Image
                            source={require('@/../assets/images/green-checkmark.png')}
                            style={{ width: 18, height: 18, marginLeft: 6 }}
                          />
                        )}
                      </View>
                      <Text style={{ color: colors.textSecondary, fontSize: 14, marginTop: 2, fontFamily: 'SFProRounded-Semibold' }}>
                        {wallet.balance?.toFixed(4) || '0.0000'} SOL (${wallet.balanceUsd?.toFixed(2) || '0.00'})
                      </Text>
                    </View>
                    <Pressable
                      onPress={async () => {
                        await Clipboard.setStringAsync(wallet.publicKey);
                        Alert.alert('Copied', 'Wallet address copied to clipboard');
                      }}
                      className="active:opacity-60"
                      style={{ padding: 6 }}
                    >
                      <Copy size={18} color={colors.textSecondary} strokeWidth={1.5} />
                    </Pressable>
                  </View>

                  {/* Export Private Key */}
                  <Pressable
                    onPress={async () => {
                      Alert.alert(
                        'Export Private Key',
                        'Are you sure you want to export your private key? Never share this with anyone.',
                        [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Export',
                            style: 'destructive',
                            onPress: async () => {
                              const pk = await exportPrivateKey(wallet.publicKey);
                              if (pk) {
                                await Clipboard.setStringAsync(pk);
                                Alert.alert('Copied', 'Private key copied to clipboard. Keep it safe!');
                              }
                            },
                          },
                        ]
                      );
                    }}
                    className="active:opacity-60"
                    style={{ marginTop: 10 }}
                  >
                    <Text style={{ color: colors.textTertiary, fontSize: 13, letterSpacing: -0.2, fontFamily: 'SFProRounded-Semibold' }}>Export Private Key</Text>
                  </Pressable>
                </View>
              ))
            )}
          </ScrollView>
        </View>
      </SettingsScreen>

      {/* Import Wallet Modal */}
      <Modal
        visible={showImportWallet}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => {
          setShowImportWallet(false);
          setPrivateKeyInput('');
          setImportError('');
        }}
      >
        <View style={{ flex: 1, backgroundColor: colors.background }}>
          <SafeAreaView style={{ flex: 1 }} edges={['top']}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 12 }}>
              <Pressable
                onPress={() => {
                  setShowImportWallet(false);
                  setPrivateKeyInput('');
                  setImportError('');
                }}
                className="active:opacity-60"
              >
                <X size={24} color={colors.text} strokeWidth={1.5} />
              </Pressable>
              <Text style={{ color: colors.text, fontSize: 17, fontWeight: '600', letterSpacing: -0.4, fontFamily: 'SFProRounded-Bold' }}>Import Wallet</Text>
              <View style={{ width: 24 }} />
            </View>

            <View style={{ flex: 1, paddingHorizontal: 20, paddingTop: 24 }}>
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: '500', marginBottom: 12, letterSpacing: -0.3, fontFamily: 'SFProRounded-Semibold' }}>Private Key</Text>
              <TextInput
                style={{
                  backgroundColor: colors.inputBackground,
                  borderRadius: 14,
                  paddingHorizontal: 16,
                  paddingVertical: 16,
                  color: colors.text,
                  fontSize: 15,
                  letterSpacing: -0.3,
                  minHeight: 100,
                  textAlignVertical: 'top',
                  fontFamily: 'SFProRounded-Semibold',
                }}
                value={privateKeyInput}
                onChangeText={(text) => {
                  setPrivateKeyInput(text);
                  setImportError('');
                }}
                placeholder="Enter your Solana private key (base58 or JSON array)"
                placeholderTextColor={colors.textTertiary}
                multiline
                autoCapitalize="none"
                autoCorrect={false}
              />

              {importError ? (
                <Text style={{ color: colors.danger, fontSize: 14, marginTop: 12, letterSpacing: -0.2, fontFamily: 'SFProRounded-Semibold' }}>{importError}</Text>
              ) : null}

              <Pressable
                onPress={async () => {
                  if (!privateKeyInput.trim()) {
                    setImportError('Please enter a private key');
                    return;
                  }

                  setIsImporting(true);
                  const result = await addWallet(privateKeyInput.trim());
                  setIsImporting(false);

                  if (result.success) {
                    setShowImportWallet(false);
                    setPrivateKeyInput('');
                    setImportError('');
                    Alert.alert('Success', 'Wallet imported successfully!');
                  } else {
                    setImportError(result.error || 'Failed to import wallet');
                  }
                }}
                disabled={isImporting}
                style={{
                  backgroundColor: isImporting ? colors.textTertiary : '#fff',
                  borderRadius: 14,
                  paddingVertical: 16,
                  alignItems: 'center',
                  marginTop: 24,
                }}
                className="active:opacity-80"
              >
                {isImporting ? (
                  <ActivityIndicator size="small" color="#000" />
                ) : (
                  <Text style={{ color: '#000', fontWeight: '600', fontSize: 17, letterSpacing: -0.4, fontFamily: 'SFProRounded-Bold' }}>Import Wallet</Text>
                )}
              </Pressable>

              <Text style={{ color: colors.textTertiary, fontSize: 13, marginTop: 16, textAlign: 'center', lineHeight: 18, letterSpacing: -0.2, fontFamily: 'SFProRounded-Semibold' }}>
                Your private key is stored securely on your device and never leaves your phone.
              </Text>
            </View>
          </SafeAreaView>
        </View>
      </Modal>

      {/* Appearance Screen */}
      <SettingsScreen visible={showAppearance} onClose={() => setShowAppearance(false)} title="Appearance">
        <View className="flex-1 px-5 pt-6">
          <View style={{ backgroundColor: colors.card, borderRadius: 14, paddingHorizontal: 16 }}>
            <Pressable
              onPress={() => handleAppearanceChange('dark')}
              style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 16 }}
              className="active:opacity-60"
            >
              <Text style={{ flex: 1, color: colors.text, fontSize: 17, letterSpacing: -0.4, fontFamily: 'SFProRounded-Semibold' }}>Dark</Text>
              {themeMode === 'dark' && <Check size={20} color={colors.primary} strokeWidth={2} />}
            </Pressable>
          </View>

          <Text style={{
            color: colors.textTertiary,
            fontSize: 14,
            marginTop: 24,
            textAlign: 'center',
            letterSpacing: -0.2,
            fontFamily: 'SFProRounded-Semibold',
          }}>
            More appearances coming soon
          </Text>
        </View>
      </SettingsScreen>

      {/* Notifications Screen */}
      <SettingsScreen visible={showNotifications} onClose={() => setShowNotifications(false)} title="Notifications">
        <ScrollView className="flex-1 px-5 pt-6">
          <View style={{ backgroundColor: colors.card, borderRadius: 14, paddingHorizontal: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 16 }}>
              <Text style={{ color: colors.text, fontSize: 17, letterSpacing: -0.4, fontFamily: 'SFProRounded-Semibold' }}>Push Notifications</Text>
              <Switch
                value={pushNotifications}
                onValueChange={setPushNotifications}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor="#fff"
              />
            </View>
            <View style={{ height: 0.5, backgroundColor: colors.border }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 16 }}>
              <Text style={{ color: colors.text, fontSize: 17, letterSpacing: -0.4, fontFamily: 'SFProRounded-Semibold' }}>Price Alerts</Text>
              <Switch
                value={priceAlerts}
                onValueChange={setPriceAlerts}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor="#fff"
              />
            </View>
            <View style={{ height: 0.5, backgroundColor: colors.border }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 16 }}>
              <Text style={{ color: colors.text, fontSize: 17, letterSpacing: -0.4, fontFamily: 'SFProRounded-Semibold' }}>Trade Notifications</Text>
              <Switch
                value={tradeNotifications}
                onValueChange={setTradeNotifications}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor="#fff"
              />
            </View>
          </View>
        </ScrollView>
      </SettingsScreen>

      {/* Transactions Screen */}
      <SettingsScreen visible={showHistory} onClose={() => setShowHistory(false)} title="Transaction History">
        <View className="flex-1 px-5 pt-6">
          {walletTransactions.length === 0 ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <Clock size={48} color={colors.textTertiary} strokeWidth={1.5} />
              <Text style={{ color: colors.textSecondary, fontSize: 17, marginTop: 16, letterSpacing: -0.4, fontFamily: 'SFProRounded-Semibold' }}>No transactions yet</Text>
            </View>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false}>
              {walletTransactions.map((tx: Transaction) => (
                <Pressable
                  key={tx.id}
                  onPress={() => {
                    if (tx.signature) {
                      Linking.openURL(`https://solscan.io/tx/${tx.signature}`);
                    }
                  }}
                  style={{
                    backgroundColor: colors.card,
                    borderRadius: 14,
                    padding: 16,
                    marginBottom: 12,
                    flexDirection: 'row',
                    alignItems: 'center',
                  }}
                  className="active:opacity-70"
                >
                  {/* Transaction Icon */}
                  <View
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                      backgroundColor: tx.type === 'buy' ? 'rgba(52, 199, 89, 0.15)' : 'rgba(255, 69, 58, 0.15)',
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginRight: 12,
                    }}
                  >
                    {tx.tokenImage ? (
                      <Image
                        source={{ uri: tx.tokenImage }}
                        style={{ width: 44, height: 44, borderRadius: 22 }}
                      />
                    ) : tx.type === 'buy' ? (
                      <ArrowDownLeft size={22} color={colors.primary} strokeWidth={2} />
                    ) : (
                      <ArrowUpRight size={22} color={colors.danger} strokeWidth={2} />
                    )}
                  </View>

                  {/* Transaction Details */}
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600', letterSpacing: -0.3, fontFamily: 'SFProRounded-Semibold' }}>
                        {tx.type === 'buy' ? 'Bought' : tx.type === 'sell' ? 'Sold' : tx.type.charAt(0).toUpperCase() + tx.type.slice(1)}
                      </Text>
                      <Text style={{ color: colors.textSecondary, fontSize: 16, marginLeft: 4, letterSpacing: -0.3, fontFamily: 'SFProRounded-Semibold' }}>
                        {tx.tokenSymbol}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
                      <Text style={{ color: colors.textTertiary, fontSize: 13, letterSpacing: -0.2, fontFamily: 'SFProRounded-Semibold' }}>
                        {formatDate(tx.timestamp)}
                      </Text>
                      <View
                        style={{
                          width: 4,
                          height: 4,
                          borderRadius: 2,
                          backgroundColor: colors.textTertiary,
                          marginHorizontal: 6,
                        }}
                      />
                      <Text
                        style={{
                          color: tx.status === 'success' ? colors.primary : tx.status === 'failed' ? colors.danger : colors.textTertiary,
                          fontSize: 13,
                          fontWeight: '500',
                          letterSpacing: -0.2,
                          fontFamily: 'SFProRounded-Semibold',
                        }}
                      >
                        {tx.status === 'success' ? 'Confirmed' : tx.status === 'failed' ? 'Failed' : 'Pending'}
                      </Text>
                    </View>
                  </View>

                  {/* Amount */}
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text
                      style={{
                        color: tx.type === 'buy' ? colors.primary : colors.danger,
                        fontSize: 16,
                        fontWeight: '600',
                        letterSpacing: -0.3,
                        fontFamily: 'SFProRounded-Semibold',
                      }}
                    >
                      {tx.type === 'buy' ? '-' : '+'}${tx.amountUsd.toFixed(2)}
                    </Text>
                    {tx.solAmount !== undefined && tx.solAmount > 0 && (
                      <Text style={{ color: colors.textTertiary, fontSize: 13, marginTop: 2, letterSpacing: -0.2, fontFamily: 'SFProRounded-Semibold' }}>
                        {tx.solAmount.toFixed(4)} SOL
                      </Text>
                    )}
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </View>
      </SettingsScreen>

      {/* Language Screen */}
      <SettingsScreen visible={showLanguage} onClose={() => setShowLanguage(false)} title="Language">
        <View className="flex-1 px-5 pt-6">
          <View style={{ backgroundColor: colors.card, borderRadius: 14, paddingHorizontal: 16 }}>
            {(['en', 'es', 'fr', 'de', 'zh', 'ja'] as LanguageCode[]).map((langCode, index, arr) => (
              <View key={langCode}>
                <Pressable
                  onPress={() => { setLanguage(langCode); setShowLanguage(false); }}
                  style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 16 }}
                  className="active:opacity-60"
                >
                  <Text style={{ flex: 1, color: colors.text, fontSize: 17, letterSpacing: -0.4, fontFamily: 'SFProRounded-Semibold' }}>{languageNames[langCode]}</Text>
                  {currentLanguage === langCode && <Check size={20} color={colors.primary} strokeWidth={2} />}
                </Pressable>
                {index < arr.length - 1 && <View style={{ height: 0.5, backgroundColor: colors.border }} />}
              </View>
            ))}
          </View>
        </View>
      </SettingsScreen>

      {/* Settings Screen (Swap Settings) */}
      <SettingsScreen visible={showSettings} onClose={() => setShowSettings(false)} title="Swap Settings">
        <ScrollView className="flex-1 px-5 pt-6">
          <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '600', marginBottom: 12, letterSpacing: 0.5, textTransform: 'uppercase', fontFamily: 'SFProRounded-Semibold' }}>Slippage Tolerance</Text>
          <View style={{ flexDirection: 'row', marginBottom: 24 }}>
            {['0.5', '1', '2', '5'].map((val) => (
              <Pressable
                key={val}
                onPress={() => setSlippage(val)}
                style={{
                  flex: 1,
                  paddingVertical: 14,
                  marginRight: val !== '5' ? 8 : 0,
                  borderRadius: 12,
                  backgroundColor: slippage === val ? colors.primary : colors.card,
                  alignItems: 'center',
                }}
                className="active:opacity-70"
              >
                <Text style={{ color: slippage === val ? '#000' : colors.text, fontWeight: '600', fontSize: 15, fontFamily: 'SFProRounded-Semibold' }}>{val}%</Text>
              </Pressable>
            ))}
          </View>

          <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '600', marginBottom: 12, letterSpacing: 0.5, textTransform: 'uppercase', fontFamily: 'SFProRounded-Semibold' }}>Priority Fee</Text>
          <View style={{ backgroundColor: colors.card, borderRadius: 14, paddingHorizontal: 16 }}>
            {(['auto', 'low', 'medium', 'high'] as const).map((fee, index) => (
              <View key={fee}>
                <Pressable
                  onPress={() => setPriorityFee(fee)}
                  style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 16 }}
                  className="active:opacity-60"
                >
                  <Text style={{ flex: 1, color: colors.text, fontSize: 17, letterSpacing: -0.4, fontFamily: 'SFProRounded-Semibold' }}>
                    {fee === 'auto' ? 'Auto' : fee === 'low' ? 'Low' : fee === 'medium' ? 'Medium' : 'High'}
                  </Text>
                  {priorityFee === fee && <Check size={20} color={colors.primary} strokeWidth={2} />}
                </Pressable>
                {index < 3 && <View style={{ height: 0.5, backgroundColor: colors.border }} />}
              </View>
            ))}
          </View>

          <Text style={{ color: colors.textSecondary, fontSize: 14, marginTop: 16, lineHeight: 20, letterSpacing: -0.2, fontFamily: 'SFProRounded-Semibold' }}>
            Slippage tolerance is the maximum price change you're willing to accept between when you submit a trade and when it's executed.
          </Text>
        </ScrollView>
      </SettingsScreen>

      {/* Legal Screen */}
      <SettingsScreen visible={showLegal} onClose={() => setShowLegal(false)} title="Legal">
        <View className="flex-1 px-5 pt-6">
          <View style={{ backgroundColor: colors.card, borderRadius: 14 }}>
            <Pressable
              onPress={() => Linking.openURL('https://burst.app/terms')}
              className="flex-row items-center py-4 active:opacity-60"
              style={{ paddingHorizontal: 16 }}
            >
              <FileText size={20} color={colors.textSecondary} strokeWidth={1.5} style={{ marginRight: 16 }} />
              <Text style={{ flex: 1, fontSize: 16, fontWeight: '400', color: colors.text, letterSpacing: -0.3, fontFamily: 'SFProRounded-Semibold' }}>Terms of Service</Text>
              <ExternalLink size={18} color={colors.textTertiary} strokeWidth={1.5} />
            </Pressable>
            <View style={{ height: 0.5, backgroundColor: colors.divider, marginLeft: 52 }} />
            <Pressable
              onPress={() => Linking.openURL('https://burst.app/privacy')}
              className="flex-row items-center py-4 active:opacity-60"
              style={{ paddingHorizontal: 16 }}
            >
              <FileText size={20} color={colors.textSecondary} strokeWidth={1.5} style={{ marginRight: 16 }} />
              <Text style={{ flex: 1, fontSize: 16, fontWeight: '400', color: colors.text, letterSpacing: -0.3, fontFamily: 'SFProRounded-Semibold' }}>Privacy Policy</Text>
              <ExternalLink size={18} color={colors.textTertiary} strokeWidth={1.5} />
            </Pressable>
          </View>
        </View>
      </SettingsScreen>

      {/* Favorites Screen */}
      <SettingsScreen visible={showFavorites} onClose={() => setShowFavorites(false)} title="Favorites">
        <View className="flex-1">
          {favorites.length === 0 ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <Star size={48} color={colors.textTertiary} strokeWidth={1.5} />
              <Text style={{ color: colors.textSecondary, fontSize: 17, marginTop: 16, letterSpacing: -0.4, fontFamily: 'SFProRounded-Semibold' }}>No favorites yet</Text>
              <Text style={{ color: colors.textTertiary, fontSize: 14, marginTop: 8, textAlign: 'center', paddingHorizontal: 40, letterSpacing: -0.2, fontFamily: 'SFProRounded-Semibold' }}>
                Tap the star icon on any coin to add it to your favorites
              </Text>
            </View>
          ) : (
            <ScrollView className="flex-1 px-5 pt-4" showsVerticalScrollIndicator={false}>
              {favorites.map((coin: FavoriteCoin) => (
                <Pressable
                  key={coin.address}
                  onPress={() => {
                    setShowFavorites(false);
                    router.push(`/token/${coin.address}`);
                  }}
                  style={{
                    backgroundColor: colors.card,
                    borderRadius: 14,
                    padding: 14,
                    marginBottom: 10,
                    flexDirection: 'row',
                    alignItems: 'center',
                  }}
                  className="active:opacity-70"
                >
                  {/* Coin Image */}
                  {coin.imageUrl ? (
                    <Image
                      source={{ uri: coin.imageUrl }}
                      style={{ width: 44, height: 44, borderRadius: 22, marginRight: 12 }}
                    />
                  ) : (
                    <View style={{
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                      backgroundColor: colors.backgroundTertiary,
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginRight: 12,
                    }}>
                      <Text style={{ color: colors.textSecondary, fontWeight: '600', fontSize: 14, fontFamily: 'SFProRounded-Semibold' }}>
                        {coin.symbol.slice(0, 2)}
                      </Text>
                    </View>
                  )}

                  {/* Coin Info */}
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '600', letterSpacing: -0.3, fontFamily: 'SFProRounded-Semibold' }}>
                      {coin.name}
                    </Text>
                    <Text style={{ color: colors.textSecondary, fontSize: 14, marginTop: 2, letterSpacing: -0.2, fontFamily: 'SFProRounded-Semibold' }}>
                      {coin.symbol} • {coin.chainId}
                    </Text>
                  </View>

                  {/* Remove Button */}
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      Alert.alert(
                        'Remove Favorite',
                        `Remove ${coin.name} from favorites?`,
                        [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Remove',
                            style: 'destructive',
                            onPress: () => removeFavorite(coin.address),
                          },
                        ]
                      );
                    }}
                    style={{ padding: 8 }}
                    className="active:opacity-60"
                  >
                    <Trash2 size={20} color={colors.danger} strokeWidth={1.5} />
                  </Pressable>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </View>
      </SettingsScreen>
    </View>
  );
}
