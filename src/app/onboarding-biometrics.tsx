import { useState } from 'react';
import { View, Text, Pressable, ActivityIndicator, Alert, Switch } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Haptics from 'expo-haptics';
import Svg, { Path } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BACKEND_URL = process.env.EXPO_PUBLIC_VIBECODE_BACKEND_URL || 'http://localhost:3000';

// White Face ID icon
function FaceIdIcon({ size = 80 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {/* Face outline corners */}
      <Path d="M7 3H5a2 2 0 00-2 2v2" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" />
      <Path d="M17 3h2a2 2 0 012 2v2" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" />
      <Path d="M7 21H5a2 2 0 01-2-2v-2" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" />
      <Path d="M17 21h2a2 2 0 002-2v-2" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" />
      {/* Face features */}
      <Path d="M9 9v1" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" />
      <Path d="M15 9v1" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" />
      <Path d="M12 9v3" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" />
      <Path d="M9 15c.5.5 1.5 1 3 1s2.5-.5 3-1" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" />
    </Svg>
  );
}

export default function OnboardingBiometricsScreen() {
  const [biometricsEnabled, setBiometricsEnabled] = useState(true);
  const [isLoading, setIsLoading] = useState(false);

  const handleContinue = async () => {
    try {
      setIsLoading(true);
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      if (biometricsEnabled) {
        // Check if biometrics is available
        const compatible = await LocalAuthentication.hasHardwareAsync();
        const enrolled = await LocalAuthentication.isEnrolledAsync();

        if (!compatible) {
          Alert.alert(
            'Not Available',
            'Biometric authentication is not available on this device.',
            [{ text: 'Continue Anyway', onPress: () => completeOnboarding(false) }]
          );
          return;
        }

        if (!enrolled) {
          Alert.alert(
            'Not Set Up',
            'Please set up Face ID or Touch ID in your device settings first.',
            [{ text: 'Continue Anyway', onPress: () => completeOnboarding(false) }]
          );
          return;
        }

        // Authenticate to confirm
        const result = await LocalAuthentication.authenticateAsync({
          promptMessage: 'Enable biometric authentication',
          fallbackLabel: 'Use passcode',
        });

        if (result.success) {
          await completeOnboarding(true);
        } else {
          // User cancelled or failed, continue without biometrics
          await completeOnboarding(false);
        }
      } else {
        await completeOnboarding(false);
      }
    } catch (error) {
      console.error('Biometrics setup error:', error);
      Alert.alert('Error', 'Failed to set up biometrics. Please try again.');
      setIsLoading(false);
    }
  };

  const completeOnboarding = async (biometrics: boolean) => {
    try {
      const token = await AsyncStorage.getItem('auth_token');

      if (!token) {
        Alert.alert('Error', 'Please sign in again');
        router.replace('/sign-in');
        return;
      }

      const response = await fetch(`${BACKEND_URL}/api/auth/onboarding/complete`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ biometricsEnabled: biometrics }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to complete onboarding');
      }

      // Store biometrics preference locally
      await AsyncStorage.setItem('biometrics_enabled', biometrics ? 'true' : 'false');

      // Mark onboarding as complete locally so the AuthGate knows immediately
      await AsyncStorage.setItem('onboarding_completed', 'true');

      // Set flag so wallet page knows to show the profile setup popup
      await AsyncStorage.setItem('just_completed_onboarding', 'true');

      // Navigate to main app
      router.replace('/(tabs)');
    } catch (error) {
      console.error('Complete onboarding error:', error);
      Alert.alert('Error', 'Failed to complete setup. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSkip = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await completeOnboarding(false);
  };

  const handleToggle = async (value: boolean) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setBiometricsEnabled(value);
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      <SafeAreaView style={{ flex: 1 }}>
        {/* Content */}
        <View style={{ flex: 1, paddingHorizontal: 24, justifyContent: 'center' }}>
          {/* White Face ID Icon */}
          <View style={{ alignItems: 'center', marginBottom: 32 }}>
            <FaceIdIcon size={100} />
          </View>

          {/* Title */}
          <Text style={{
            color: '#ffffff',
            fontSize: 28,
            fontWeight: '700',
            textAlign: 'center',
            marginBottom: 12,
            letterSpacing: -0.5,
           fontFamily: 'SFProRounded-Bold'}}>
            Protect your bag
          </Text>

          {/* Subtitle */}
          <Text style={{
            color: '#888888',
            fontSize: 16,
            textAlign: 'center',
            marginBottom: 32,
            lineHeight: 22,
            paddingHorizontal: 20,
           fontFamily: 'SFProRounded-Semibold'}}>
            Use Face ID or Touch ID to securely protect your wallet and transactions.
          </Text>

          {/* Biometrics toggle card */}
          <View style={{
            backgroundColor: '#1a1a1a',
            borderRadius: 16,
            padding: 16,
            flexDirection: 'row',
            alignItems: 'center',
          }}>
            <View style={{
              width: 44,
              height: 44,
              backgroundColor: '#1a3d2e',
              borderRadius: 12,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              <FaceIdIcon size={28} />
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={{ color: '#ffffff', fontSize: 16, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>
                Enable Biometrics
              </Text>
              <Text style={{ color: '#666666', fontSize: 14, marginTop: 2 , fontFamily: 'SFProRounded-Semibold'}}>
                You can change this later in Settings.
              </Text>
            </View>
            <Switch
              value={biometricsEnabled}
              onValueChange={handleToggle}
              trackColor={{ false: '#333333', true: '#ffffff' }}
              thumbColor="#ffffff"
              ios_backgroundColor="#333333"
            />
          </View>
        </View>

        {/* Bottom buttons */}
        <View style={{ paddingHorizontal: 24, paddingBottom: 20 }}>
          {/* Continue button */}
          <Pressable
            onPress={handleContinue}
            disabled={isLoading}
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 16,
              paddingVertical: 18,
              alignItems: 'center',
              marginBottom: 12,
              opacity: isLoading ? 0.7 : 1,
            }}
            className="active:opacity-80"
          >
            {isLoading ? (
              <ActivityIndicator color="#000000" />
            ) : (
              <Text style={{
                color: '#000000',
                fontWeight: '700',
                fontSize: 18,
                letterSpacing: -0.3,
               fontFamily: 'SFProRounded-Bold'}}>
                Continue
              </Text>
            )}
          </Pressable>

          {/* Skip button */}
          <Pressable
            onPress={handleSkip}
            disabled={isLoading}
            style={{ paddingVertical: 12, alignItems: 'center', opacity: isLoading ? 0.5 : 1 }}
            className="active:opacity-60"
          >
            <Text style={{ color: '#ffffff', fontSize: 16, fontWeight: '600' , fontFamily: 'SFProRounded-Semibold'}}>
              Skip
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}
