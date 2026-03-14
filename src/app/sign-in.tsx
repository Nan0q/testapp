import { useState, useRef, useCallback } from 'react';
import { View, Text, Pressable, ActivityIndicator, Modal, TextInput, Platform, Alert, KeyboardAvoidingView } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation } from '@tanstack/react-query';
import { useTheme } from '@/lib/theme-store';
import { router } from 'expo-router';
import { Mail, Wallet, ChevronLeft } from 'lucide-react-native';
import Svg, { Path } from 'react-native-svg';
import { useAuthStore } from '@/lib/auth-store';
import { useOAuth, useAuth, useClerk } from '@clerk/expo';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Required by @clerk/expo to resolve dynamic imports for OAuth
void AuthSession;
void WebBrowser;

const BurstLogo = require('../../assets/images/burst-logo.png');
const BACKEND_URL = process.env.EXPO_PUBLIC_VIBECODE_BACKEND_URL || process.env.EXPO_PUBLIC_BACKEND_URL || '';

// X (Twitter) logo
function XLogo({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="white">
      <Path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </Svg>
  );
}

// Apple logo
function AppleLogo({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="white">
      <Path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09l.01-.01zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
    </Svg>
  );
}

// Google G logo
function GoogleLogo({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
      <Path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
      <Path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
      <Path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
    </Svg>
  );
}

export default function SignInScreen() {
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [emailStep, setEmailStep] = useState<'email' | 'password'>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const signIn = useAuthStore((s) => s.signIn);
  const signUp = useAuthStore((s) => s.signUp);
  const signInWithProvider = useAuthStore((s) => s.signInWithProvider);
  const { colors } = useTheme();
  const emailInputRef = useRef<TextInput>(null);
  const passwordInputRef = useRef<TextInput>(null);
  const { signOut: clerkSignOut } = useAuth();
  const clerk = useClerk();

  const { startOAuthFlow: startGoogleOAuth } = useOAuth({ strategy: 'oauth_google' });
  const { startOAuthFlow: startTwitterOAuth } = useOAuth({ strategy: 'oauth_x' });
  const { startOAuthFlow: startAppleOAuth } = useOAuth({ strategy: 'oauth_apple' });

  // Helper: after Clerk OAuth succeeds, sync with our backend
  const syncClerkUserToBackend = useCallback(async (
    providerKey: 'google' | 'apple' | 'twitter',
    clerkSignIn: any,
    clerkSignUp: any,
  ) => {
    // Wait briefly for Clerk session to propagate after setActive
    await new Promise(resolve => setTimeout(resolve, 500));

    // Get the stable Clerk user ID - try multiple sources
    const activeSession = clerk.session;
    const clerkUserId = activeSession?.user?.id
      || clerkSignUp?.createdUserId
      || clerkSignIn?.userData?.id
      || clerkSignIn?.id
      || null;

    if (!clerkUserId) {
      console.error('[Auth] Could not get Clerk user ID. Session:', !!activeSession, 'SignIn:', !!clerkSignIn, 'SignUp:', !!clerkSignUp);
      throw new Error('Could not get Clerk user ID');
    }

    console.log(`[Auth] Syncing ${providerKey} user to backend, clerkUserId: ${clerkUserId}`);

    // Get user details
    const sessionUser = activeSession?.user;
    const clerkEmail = sessionUser?.primaryEmailAddress?.emailAddress
      || clerkSignUp?.emailAddress
      || clerkSignIn?.identifier
      || undefined;
    const clerkName = [
      sessionUser?.firstName || clerkSignUp?.firstName || clerkSignIn?.userData?.firstName,
      sessionUser?.lastName || clerkSignUp?.lastName || clerkSignIn?.userData?.lastName,
    ].filter(Boolean).join(' ') || undefined;

    // Create or find the user on our backend
    await signInWithProvider(providerKey, clerkUserId, {
      email: clerkEmail ?? null,
      name: clerkName ?? null,
      providerId: clerkUserId,
    });

    console.log(`[Auth] Backend sync complete for ${providerKey}`);
  }, [clerk, signInWithProvider]);

  const handleOAuth = useCallback(async (startOAuthFlow: ReturnType<typeof useOAuth>['startOAuthFlow'], providerName: string) => {
    const providerKey = providerName === 'X' ? 'twitter' : providerName.toLowerCase() as 'google' | 'apple' | 'twitter';
    try {
      setIsLoading(true);

      // Clear local onboarding flag so AuthGate re-checks from server
      await AsyncStorage.removeItem('onboarding_completed');

      const { createdSessionId, setActive, signIn: clerkSignIn, signUp: clerkSignUp } = await startOAuthFlow();

      console.log(`[Auth] ${providerName} OAuth result: sessionId=${createdSessionId ? 'present' : 'missing'}`);

      if (createdSessionId && setActive) {
        await setActive({ session: createdSessionId });

        // Sync the Clerk user to our backend (creates account if new, finds existing if returning)
        await syncClerkUserToBackend(providerKey, clerkSignIn, clerkSignUp);

        // AuthGate handles routing:
        // - New user (no onboarding) -> /onboarding-wallet
        // - Returning user (onboarding done) -> /(tabs)
      }
    } catch (err: any) {
      console.error(`${providerName} OAuth error:`, err);

      // If error is "already signed in", sign out of Clerk first and retry
      const errMsg = err?.message || err?.toString?.() || '';
      if (errMsg.includes('already signed in') || errMsg.includes("You're already signed in")) {
        try {
          await clerkSignOut();
          const { createdSessionId, setActive, signIn: clerkSignIn, signUp: clerkSignUp } = await startOAuthFlow();
          if (createdSessionId && setActive) {
            await setActive({ session: createdSessionId });
            await syncClerkUserToBackend(providerKey, clerkSignIn, clerkSignUp);
          }
          return;
        } catch (retryErr: any) {
          console.error(`${providerName} OAuth retry error:`, retryErr);
          Alert.alert('Error', `Failed to sign in with ${providerName}. Please try again.`);
        }
        return;
      }

      const errorsArray = Array.isArray(err?.errors)
        ? err.errors
        : Array.isArray(err?.data?.errors)
          ? err.data.errors
          : [];

      const isXProvider = providerName === 'X';
      const hasRateLimit =
        err?.code === 88 ||
        errMsg.toLowerCase().includes('rate limit') ||
        errorsArray.some(
          (e: any) =>
            e?.code === 88 ||
            typeof e?.message === 'string' && e.message.toLowerCase().includes('rate limit')
        );

      if (isXProvider && hasRateLimit) {
        Alert.alert(
          'X sign-in is busy',
          'X is currently rate limiting login requests. Please try again in a bit or use another sign-in option.'
        );
        return;
      }

      Alert.alert('Error', `Failed to sign in with ${providerName}. Please try again.`);
    } finally {
      setIsLoading(false);
    }
  }, [syncClerkUserToBackend, clerkSignOut]);

  const handleGoogleSignIn = useCallback(() => handleOAuth(startGoogleOAuth, 'Google'), [handleOAuth, startGoogleOAuth]);
  const handleXSignIn = useCallback(() => handleOAuth(startTwitterOAuth, 'X'), [handleOAuth, startTwitterOAuth]);
  const handleAppleSignIn = useCallback(() => handleOAuth(startAppleOAuth, 'Apple'), [handleOAuth, startAppleOAuth]);

  const handleWalletSignIn = async () => {
    try {
      setIsLoading(true);
      const walletEmail = `wallet_${Date.now()}@burst.app`;
      const walletPassword = `wallet_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      await signUp(walletEmail, walletPassword, 'Wallet User');
    } catch (error) {
      console.error('Wallet sign-in error:', error);
      Alert.alert('Error', 'Failed to create wallet account. Please try again.');
      setIsLoading(false);
    }
  };


  // Email auth uses the existing backend auth endpoints
  const emailSignInMutation = useMutation({
    mutationFn: async () => {
      const trimmedEmail = email.trim().toLowerCase();
      const trimmedPassword = password.trim();

      // Validate password length
      if (trimmedPassword.length < 6) {
        throw new Error('Password must be at least 6 characters');
      }

      if (isSignUp) {
        await signUp(trimmedEmail, trimmedPassword);
      } else {
        try {
          await signIn(trimmedEmail, trimmedPassword);
        } catch (err: any) {
          const msg = err?.message?.toLowerCase() || '';
          // If account doesn't exist, prompt user to sign up
          if (msg.includes('not found') || msg.includes('no account') || msg.includes('invalid') || msg.includes('credentials')) {
            throw new Error('No account found with this email. Tap "Sign Up" below to create one.');
          }
          throw err;
        }
      }
    },
    onSuccess: () => {
      setShowEmailModal(false);
      setEmailStep('email');
      setEmail('');
      setPassword('');
      setIsSignUp(false);
      // Let AuthGate handle routing (checks onboarding status)
      // New users -> onboarding, returning users -> (tabs)
    },
    onError: (error: Error) => {
      Alert.alert('Error', error.message || 'Authentication failed');
    },
  });

  const handleEmailContinue = () => {
    if (!email.trim()) return;

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      Alert.alert('Invalid Email', 'Please enter a valid email address.');
      return;
    }

    setEmailStep('password');
    setTimeout(() => passwordInputRef.current?.focus(), 100);
  };

  const handlePasswordSubmit = () => {
    const trimmedPassword = password.trim();
    if (!email.trim() || !trimmedPassword) return;
    if (trimmedPassword.length < 6) {
      Alert.alert('Password Too Short', 'Password must be at least 6 characters.');
      return;
    }
    emailSignInMutation.mutate();
  };

  const handleEmailModalClose = () => {
    setShowEmailModal(false);
    setEmailStep('email');
    setEmail('');
    setPassword('');
  };

  const openEmailModal = () => {
    setShowEmailModal(true);
    setEmailStep('email');
    setTimeout(() => emailInputRef.current?.focus(), 300);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaView className="flex-1">
        {/* Logo Section */}
        <View style={{ flex: 1.2, justifyContent: 'center', alignItems: 'center' }}>
          <Image
            source={BurstLogo}
            style={{ width: 140, height: 140 }}
            contentFit="contain"
            cachePolicy="memory-disk"
            priority="high"
          />
        </View>

        {/* Auth Buttons Section */}
        <View style={{ paddingHorizontal: 24, paddingBottom: 20 }}>
          {/* Continue with X */}
          <Pressable
            onPress={handleXSignIn}
            disabled={isLoading}
            style={{
              backgroundColor: colors.card,
              borderRadius: 14,
              paddingVertical: 16,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 12,
              opacity: isLoading ? 0.6 : 1,
            }}
            className="active:opacity-80"
          >
            <XLogo size={18} />
            <Text style={{ color: colors.text, fontWeight: '600', fontSize: 17, marginLeft: 10, letterSpacing: -0.4 , fontFamily: 'SFProRounded-Bold'}}>
              Continue with X
            </Text>
          </Pressable>

          {/* Continue with Apple */}
          <Pressable
            onPress={handleAppleSignIn}
            disabled={isLoading}
            style={{
              backgroundColor: colors.card,
              borderRadius: 14,
              paddingVertical: 16,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 20,
              opacity: isLoading ? 0.6 : 1,
            }}
            className="active:opacity-80"
          >
            <AppleLogo size={20} />
            <Text style={{ color: colors.text, fontWeight: '600', fontSize: 17, marginLeft: 10, letterSpacing: -0.4 , fontFamily: 'SFProRounded-Bold'}}>
              Continue with Apple
            </Text>
          </Pressable>

          {/* Secondary auth icons row */}
          <View style={{ flexDirection: 'row', justifyContent: 'center', marginBottom: 28 }}>
            {/* Google */}
            <Pressable
              onPress={handleGoogleSignIn}
              disabled={isLoading}
              style={{
                width: 56,
                height: 56,
                borderRadius: 28,
                backgroundColor: colors.card,
                alignItems: 'center',
                justifyContent: 'center',
                marginHorizontal: 8,
                opacity: isLoading ? 0.6 : 1,
              }}
              className="active:opacity-80"
            >
              <GoogleLogo size={24} />
            </Pressable>

            {/* Email */}
            <Pressable
              onPress={openEmailModal}
              disabled={isLoading}
              style={{
                width: 56,
                height: 56,
                borderRadius: 28,
                backgroundColor: colors.card,
                alignItems: 'center',
                justifyContent: 'center',
                marginHorizontal: 8,
                opacity: isLoading ? 0.6 : 1,
              }}
              className="active:opacity-80"
            >
              <Mail size={24} color={colors.text} strokeWidth={1.5} />
            </Pressable>

            {/* Wallet */}
            <Pressable
              onPress={handleWalletSignIn}
              disabled={isLoading}
              style={{
                width: 56,
                height: 56,
                borderRadius: 28,
                backgroundColor: colors.card,
                alignItems: 'center',
                justifyContent: 'center',
                marginHorizontal: 8,
                opacity: isLoading ? 0.6 : 1,
              }}
              className="active:opacity-80"
            >
              <Wallet size={24} color={colors.text} strokeWidth={1.5} />
            </Pressable>
          </View>

          {/* Terms */}
          <Text style={{ color: colors.textTertiary, fontSize: 13, textAlign: 'center', lineHeight: 20, letterSpacing: -0.1 , fontFamily: 'SFProRounded-Semibold'}}>
            By continuing you agree to our{'\n'}
            <Text style={{ color: colors.textSecondary , fontFamily: 'SFProRounded-Semibold'}}>Terms of Use</Text> and <Text style={{ color: colors.textSecondary , fontFamily: 'SFProRounded-Semibold'}}>Privacy Policy</Text>.
          </Text>
        </View>
      </SafeAreaView>

      {/* Loading Overlay */}
      {isLoading && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.3)', alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="large" color="#ffffff" />
        </View>
      )}

      {/* Email Sign In Modal */}
      <Modal
        visible={showEmailModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={handleEmailModalClose}
      >
        <View style={{ flex: 1, backgroundColor: '#000000' }}>
          {/* Swipe indicator */}
          <View style={{ alignItems: 'center', paddingTop: 12, paddingBottom: 8 }}>
            <View style={{ width: 36, height: 5, backgroundColor: '#333333', borderRadius: 3 }} />
          </View>

          <SafeAreaView style={{ flex: 1 }} edges={['bottom']}>
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
              style={{ flex: 1 }}
            >
              {/* Back button */}
              <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
                <Pressable
                  onPress={emailStep === 'password' ? () => setEmailStep('email') : handleEmailModalClose}
                  style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
                  className="active:opacity-60"
                >
                  <ChevronLeft size={28} color="#888888" strokeWidth={2} />
                </Pressable>
              </View>

              {/* Content */}
              <View style={{ flex: 1, paddingHorizontal: 24, paddingTop: 40 }}>
                {/* App Logo */}
                <View style={{ alignItems: 'center', marginBottom: 24 }}>
                  <Image
                    source={BurstLogo}
                    style={{ width: 80, height: 80 }}
                    contentFit="contain"
                    cachePolicy="memory-disk"
                    priority="high"
                  />
                </View>

                {/* Title */}
                <Text style={{
                  color: '#FFFFFF',
                  fontSize: 28,
                  fontWeight: '700',
                  textAlign: 'center',
                  marginBottom: 12,
                  letterSpacing: -0.5,
                 fontFamily: 'SFProRounded-Bold'}}>
                  {emailStep === 'email' ? 'Enter your email' : 'Enter your password'}
                </Text>

                {/* Subtitle */}
                <Text style={{
                  color: '#AAAAAA',
                  fontSize: 16,
                  textAlign: 'center',
                  marginBottom: 48,
                  lineHeight: 22,
                 fontFamily: 'SFProRounded-Semibold'}}>
                  {emailStep === 'email'
                    ? "We'll use this to create your\naccount"
                    : isSignUp
                      ? 'Create a password for your account'
                      : 'Enter your password to sign in'
                  }
                </Text>

                {/* Input field */}
                <View style={{ marginBottom: 16 }}>
                  {emailStep === 'email' ? (
                    <TextInput
                      ref={emailInputRef}
                      style={{
                        backgroundColor: '#1a1a1a',
                        borderRadius: 16,
                        borderWidth: 1.5,
                        borderColor: '#333333',
                        paddingHorizontal: 20,
                        paddingVertical: 18,
                        color: '#FFFFFF',
                        fontSize: 17,
                       fontFamily: 'SFProRounded-Semibold'}}
                      placeholder="Email address"
                      placeholderTextColor="#666666"
                      value={email}
                      onChangeText={setEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoFocus
                      onSubmitEditing={handleEmailContinue}
                      returnKeyType="next"
                    />
                  ) : (
                    <TextInput
                      ref={passwordInputRef}
                      style={{
                        backgroundColor: '#1a1a1a',
                        borderRadius: 16,
                        borderWidth: 1.5,
                        borderColor: '#333333',
                        paddingHorizontal: 20,
                        paddingVertical: 18,
                        color: '#FFFFFF',
                        fontSize: 17,
                       fontFamily: 'SFProRounded-Semibold'}}
                      placeholder={isSignUp ? 'Create a password (min 6 chars)' : 'Password'}
                      placeholderTextColor="#666666"
                      value={password}
                      onChangeText={setPassword}
                      secureTextEntry
                      autoFocus
                      onSubmitEditing={handlePasswordSubmit}
                      returnKeyType="done"
                    />
                  )}
                </View>

                {/* Continue button - White */}
                <Pressable
                  onPress={emailStep === 'email' ? handleEmailContinue : handlePasswordSubmit}
                  disabled={emailSignInMutation.isPending || (emailStep === 'email' ? !email.trim() : !password.trim())}
                  style={{
                    backgroundColor: '#FFFFFF',
                    borderRadius: 16,
                    paddingVertical: 18,
                    alignItems: 'center',
                    opacity: (emailStep === 'email' ? !email.trim() : !password.trim()) ? 0.5 : 1,
                  }}
                  className="active:opacity-80"
                >
                  {emailSignInMutation.isPending ? (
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

                {/* Sign up / Sign in toggle - only show on password step */}
                {emailStep === 'password' && (
                  <Pressable onPress={() => setIsSignUp(!isSignUp)} style={{ marginTop: 20, padding: 8 }} className="active:opacity-60">
                    <Text style={{ color: '#888888', textAlign: 'center', fontSize: 15 , fontFamily: 'SFProRounded-Semibold'}}>
                      {isSignUp ? 'Already have an account? ' : "Don't have an account? "}
                      <Text style={{ color: '#FFFFFF' , fontFamily: 'SFProRounded-Semibold'}}>{isSignUp ? 'Sign In' : 'Sign Up'}</Text>
                    </Text>
                  </Pressable>
                )}
              </View>
            </KeyboardAvoidingView>
          </SafeAreaView>
        </View>
      </Modal>
    </View>
  );
}
