import { useState, useEffect } from 'react';
import { View, Text, Pressable, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Eye, Copy, Shield } from 'lucide-react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useWalletStore } from '@/lib/wallet-store';

const BACKEND_URL = process.env.EXPO_PUBLIC_VIBECODE_BACKEND_URL || 'http://localhost:3000';

// Module-level: store the result so any component instance can grab it
let walletGenerationInProgress = false;
let generatedMnemonic: string | null = null;
let generatedPublicKey: string | null = null;

// Reset module state - called when starting fresh onboarding
function resetModuleState() {
  walletGenerationInProgress = false;
  generatedMnemonic = null;
  generatedPublicKey = null;
}

export default function OnboardingWalletScreen() {
  const [isLoading, setIsLoading] = useState(true);
  const [isRevealed, setIsRevealed] = useState(false);
  const [mnemonic, setMnemonic] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const ensureWallet = async () => {
      // Check SecureStore first - if no mnemonic stored, this is a fresh start
      const storedMnemonic = await SecureStore.getItemAsync('current_mnemonic');

      // If no stored mnemonic but we have a cached one, it's stale - reset
      if (!storedMnemonic && generatedMnemonic) {
        console.log('[Onboarding] Stale module cache detected, resetting');
        resetModuleState();
      }

      // If another instance already ran and got results, use them directly
      if (generatedMnemonic) {
        console.log('[Onboarding] Using cached module-level mnemonic');
        if (!cancelled) {
          setMnemonic(generatedMnemonic);
          setIsLoading(false);
        }
        return;
      }

      // If generation is already running from another mount, wait for it
      if (walletGenerationInProgress) {
        console.log('[Onboarding] Waiting for in-progress generation...');
        const waitForResult = () => new Promise<void>((resolve) => {
          const check = setInterval(() => {
            if (!walletGenerationInProgress) {
              clearInterval(check);
              resolve();
            }
          }, 100);
        });
        await waitForResult();
        const stored = await SecureStore.getItemAsync('current_mnemonic');
        if (!cancelled) {
          setMnemonic(stored || generatedMnemonic);
          setIsLoading(false);
        }
        return;
      }

      walletGenerationInProgress = true;

      try {
        const token = await AsyncStorage.getItem('auth_token');
        console.log('[Onboarding] Token:', token ? 'exists' : 'missing');

        if (!token) {
          Alert.alert('Error', 'Please sign in again');
          router.replace('/sign-in');
          return;
        }

        // Check if we already have a stored mnemonic from a previous generation
        if (storedMnemonic) {
          console.log('[Onboarding] Found stored mnemonic, using existing');
          generatedMnemonic = storedMnemonic;
          if (!cancelled) {
            setMnemonic(storedMnemonic);
            setIsLoading(false);
          }
          return;
        }

        // Call wallet generate API
        console.log('[Onboarding] Calling wallet generate API...');
        const response = await fetch(`${BACKEND_URL}/api/auth/wallet/generate`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        });

        const data = await response.json();
        console.log('[Onboarding] Response status:', response.status);
        console.log('[Onboarding] Has mnemonic:', !!data.mnemonic);
        console.log('[Onboarding] Public key:', data.publicKey);

        if (!response.ok) {
          throw new Error(data.error || 'Failed to generate wallet');
        }

        // Store mnemonic
        if (data.mnemonic) {
          console.log('[Onboarding] Setting mnemonic, length:', data.mnemonic.split(' ').length, 'words');
          generatedMnemonic = data.mnemonic;
          await SecureStore.setItemAsync('current_mnemonic', data.mnemonic);
          if (!cancelled) setMnemonic(data.mnemonic);
        }

        // Set exactly ONE wallet in the local store
        if (data.publicKey) {
          generatedPublicKey = data.publicKey;
          if (data.secretKey) {
            await SecureStore.setItemAsync(`wallet_${data.publicKey}`, data.secretKey);
          }
          await useWalletStore.getState().clearAllWallets();
          await useWalletStore.getState().addWalletByPublicKey(data.publicKey);
          console.log('[Onboarding] Single wallet set in store:', data.publicKey);
        }
      } catch (error) {
        console.error('[Onboarding] Wallet generation error:', error);
        if (!cancelled) Alert.alert('Error', 'Failed to generate wallet. Please try again.');
      } finally {
        if (!cancelled) setIsLoading(false);
        walletGenerationInProgress = false;
        console.log('[Onboarding] Loading complete');
      }
    };

    ensureWallet();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleReveal = () => {
    console.log('[Onboarding] ====== REVEAL PRESSED ======');
    console.log('[Onboarding] Current isRevealed:', isRevealed);
    console.log('[Onboarding] Current mnemonic:', mnemonic ? `${mnemonic.substring(0, 20)}...` : 'null');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setIsRevealed(true);
    console.log('[Onboarding] Set isRevealed to true');
  };

  const handleCopy = async () => {
    console.log('[Onboarding] ====== COPY PRESSED ======');
    console.log('[Onboarding] Mnemonic exists:', !!mnemonic);
    if (!mnemonic) {
      Alert.alert('Error', 'No seed phrase to copy');
      return;
    }
    try {
      await Clipboard.setStringAsync(mnemonic);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert('Copied!', 'Seed phrase copied to clipboard');
      console.log('[Onboarding] Copy successful');
    } catch (error) {
      console.error('[Onboarding] Copy error:', error);
      Alert.alert('Error', 'Failed to copy to clipboard');
    }
  };

  const handleContinue = () => {
    console.log('[Onboarding] Continue pressed');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push('/onboarding-biometrics');
  };

  const canContinue = isRevealed || !mnemonic;

  if (isLoading) {
    return (
      <View style={styles.container}>
        <SafeAreaView style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#ffffff" />
          <Text style={styles.loadingTitle}>Generating Wallet...</Text>
          <Text style={styles.loadingSubtitle}>Creating your secure Solana wallet</Text>
        </SafeAreaView>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.content}>
          {/* Shield Icon */}
          <View style={styles.iconWrapper}>
            <View style={styles.iconContainer}>
              <Shield size={56} color="#ffffff" strokeWidth={1.5} />
            </View>
          </View>

          {/* Title */}
          <Text style={styles.title}>Back up your wallet</Text>

          {/* Subtitle */}
          <Text style={styles.subtitle}>
            This secret phrase is used to recover your assets if you lose your phone or switch to a different wallet.
          </Text>

          {/* Seed phrase box */}
          {!mnemonic ? (
            <View style={styles.seedPhraseBox}>
              <Text style={[styles.seedPhraseText, { color: '#888888', fontFamily: 'SFProRounded-Semibold' }]}>
                Your wallet is ready. Tap Continue to proceed.
              </Text>
            </View>
          ) : isRevealed ? (
            <View style={styles.seedPhraseBox}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
                {mnemonic.split(' ').map((word, index) => (
                  <View key={index} style={{
                    backgroundColor: '#252525',
                    borderRadius: 10,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    flexDirection: 'row',
                    alignItems: 'center',
                    minWidth: 90,
                  }}>
                    <Text style={{ color: '#555', fontSize: 13, fontFamily: 'SFProRounded-Semibold', marginRight: 6 }}>{index + 1}</Text>
                    <Text selectable style={{ color: '#fff', fontSize: 15, fontFamily: 'SFProRounded-Semibold' }}>{word}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : (
            <Pressable onPress={handleReveal} style={styles.revealBox}>
              <Eye size={20} color="#666666" strokeWidth={2} />
              <Text style={styles.revealText}>Tap to reveal</Text>
            </Pressable>
          )}

          {/* Copy button */}
          {mnemonic && (
            <Pressable onPress={handleCopy} style={styles.copyButton}>
              <Copy size={18} color="#888888" strokeWidth={2} />
              <Text style={styles.copyButtonText}>Copy Seed Phrase</Text>
            </Pressable>
          )}
        </View>

        {/* Bottom buttons */}
        <View style={styles.bottomButtons}>
          <Pressable
            onPress={handleContinue}
            disabled={!canContinue}
            style={[
              styles.continueButton,
              { backgroundColor: canContinue ? '#ffffff' : '#2a3a2e' }
            ]}
          >
            <Text style={[
              styles.continueButtonText,
              { color: canContinue ? '#000000' : '#5a7a5e' }
            , { fontFamily: 'SFProRounded-Semibold' }]}>
              Continue
            </Text>
          </Pressable>

        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  safeArea: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingTitle: {
    color: '#ffffff',
    fontSize: 18,
    marginTop: 20,
    fontWeight: '600',
  
    fontFamily: 'SFProRounded-Semibold',
  },
  loadingSubtitle: {
    color: '#888888',
    fontSize: 14,
    marginTop: 8,
  
    fontFamily: 'SFProRounded-Semibold',
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 60,
  },
  iconWrapper: {
    alignItems: 'center',
    marginBottom: 24,
  },
  iconContainer: {
    width: 88,
    height: 88,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1a1a1a',
  },
  title: {
    color: '#ffffff',
    fontSize: 28,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 12,

    fontFamily: 'SFProRounded-Bold',
  },
  subtitle: {
    color: '#888888',
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 32,
    lineHeight: 22,
    paddingHorizontal: 8,
  
    fontFamily: 'SFProRounded-Semibold',
  },
  seedPhraseBox: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 20,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#333333',
  },
  seedPhraseText: {
    color: '#ffffff',
    fontSize: 16,
    lineHeight: 28,
    textAlign: 'center',
  
    fontFamily: 'SFProRounded-Semibold',
  },
  revealBox: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    paddingVertical: 28,
    paddingHorizontal: 20,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#333333',
  },
  revealText: {
    color: '#666666',
    fontSize: 16,
    marginLeft: 10,
  
    fontFamily: 'SFProRounded-Semibold',
  },
  copyButton: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#333333',
  },
  copyButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '500',
    marginLeft: 10,
  
    fontFamily: 'SFProRounded-Semibold',
  },
  bottomButtons: {
    paddingHorizontal: 24,
    paddingBottom: 20,
  },
  continueButton: {
    borderRadius: 16,
    paddingVertical: 18,
    alignItems: 'center',
    marginBottom: 12,
  },
  continueButtonText: {
    fontWeight: '600',
    fontSize: 17,

    fontFamily: 'SFProRounded-Bold',
  },
});
