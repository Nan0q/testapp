import { DarkTheme, ThemeProvider } from '@react-navigation/native';
import { Stack, router, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useAuthStore } from '@/lib/auth-store';
import { useEffect, useState, useRef, useCallback } from 'react';
import { View, Text, TextInput, Animated, Easing, StyleSheet } from 'react-native';
import { NativeKeyboardProvider } from '@/components/KeyboardProvider';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Asset } from 'expo-asset';
import { useFonts } from 'expo-font';
import { ClerkProvider, ClerkLoaded } from '@clerk/expo';
import { tokenCache } from '@clerk/expo/token-cache';
import * as WebBrowser from 'expo-web-browser';
import 'expo-auth-session';
import { Image } from 'expo-image';

WebBrowser.maybeCompleteAuthSession();

const BurstLogo = require('../../assets/images/burst-logo.png');

// Critical images for splash and sign-in - load first
const criticalImages = [
  BurstLogo,
];

// All images for preloading
const imagesToPreload = [
  require('../../assets/images/burt-logo.png'),
  require('../../assets/images/deposit-icon.png'),
  require('../../assets/images/receive-icon.png'),
  require('../../assets/images/send-icon.png'),
  require('../../assets/images/create-icon.png'),
  require('../../assets/images/create-tab-icon.png'),
  require('../../assets/images/create-tab-icon-selected.png'),
  require('../../assets/images/phantom-logo.png'),
  require('../../assets/images/green-checkmark.png'),
  require('../../assets/images/pumpfun-logo.png'),
  require('../../assets/images/chain-solana.jpg'),
  require('../../assets/images/chain-eth.jpg'),
  require('../../assets/images/chain-bnb.jpg'),
  require('../../assets/images/chain-base.jpg'),
  require('../../assets/images/moonpay-logo.jpg'),
];

// Preload critical images immediately (splash + sign-in)
Asset.loadAsync(criticalImages).catch(e => console.warn('Critical image preload error:', e));

// Preload remaining images in background
setImmediate(() => {
  Asset.loadAsync(imagesToPreload).catch(e => console.warn('Image preload error:', e));
});

const BACKEND_URL = process.env.EXPO_PUBLIC_VIBECODE_BACKEND_URL || 'http://localhost:3000';

export const unstable_settings = {
  initialRouteName: 'sign-in',
};

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();

const SPLASH_DURATION = 2500;

function AnimatedSplash({ onFinish }: { onFinish: () => void }) {
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const fadeOut = useRef(new Animated.Value(1)).current;
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  useEffect(() => {
    // Hide the native splash immediately - our custom one takes over
    SplashScreen.hideAsync();

    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.15,
          duration: 800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    pulse.start();

    const timer = setTimeout(() => {
      pulse.stop();
      Animated.timing(fadeOut, {
        toValue: 0,
        duration: 400,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }).start(() => {
        onFinishRef.current();
      });
    }, SPLASH_DURATION);

    return () => {
      clearTimeout(timer);
      pulse.stop();
    };
  }, []);

  return (
    <Animated.View
      style={{
        ...StyleSheet.absoluteFillObject,
        backgroundColor: '#000000',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
        opacity: fadeOut,
      }}
    >
      <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
        <Image
          source={BurstLogo}
          style={{ width: 120, height: 120 }}
          contentFit="contain"
          cachePolicy="memory-disk"
          priority="high"
        />
      </Animated.View>
    </Animated.View>
  );
}

function AuthGate({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isLoading = useAuthStore((s) => s.isLoading);
  const checkAuth = useAuthStore((s) => s.checkAuth);
  const segments = useSegments();
  const [onboardingChecked, setOnboardingChecked] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  // Check onboarding status after authentication - ALWAYS check server
  useEffect(() => {
    const checkOnboarding = async () => {
      if (!isAuthenticated || isLoading) {
        setOnboardingChecked(false);
        return;
      }

      try {
        const token = await AsyncStorage.getItem('auth_token');
        if (!token) {
          setOnboardingChecked(true);
          setNeedsOnboarding(false);
          return;
        }

        const response = await fetch(`${BACKEND_URL}/api/auth/onboarding/status`, {
          headers: { 'Authorization': `Bearer ${token}` },
        });

        if (response.ok) {
          const data = await response.json();
          const completed = data.onboardingCompleted;
          console.log('[AuthGate] Server onboarding status:', { completed, hasWallet: data.hasWallet });
          setNeedsOnboarding(!completed);
          if (completed) {
            await AsyncStorage.setItem('onboarding_completed', 'true');
          } else {
            await AsyncStorage.removeItem('onboarding_completed');
          }
        } else {
          const localOnboardingComplete = await AsyncStorage.getItem('onboarding_completed');
          setNeedsOnboarding(localOnboardingComplete !== 'true');
        }
      } catch (error) {
        console.error('Onboarding check error:', error);
        const localOnboardingComplete = await AsyncStorage.getItem('onboarding_completed');
        setNeedsOnboarding(localOnboardingComplete !== 'true');
      } finally {
        setOnboardingChecked(true);
      }
    };

    checkOnboarding();
  }, [isAuthenticated, isLoading]);

  // Re-check local onboarding flag when segments change
  useEffect(() => {
    const recheckLocalFlag = async () => {
      if (!isAuthenticated || !onboardingChecked) return;

      const localOnboardingComplete = await AsyncStorage.getItem('onboarding_completed');
      if (localOnboardingComplete === 'true' && needsOnboarding) {
        console.log('[AuthGate] Local flag says onboarding complete, updating state');
        setNeedsOnboarding(false);
      }
    };

    recheckLocalFlag();
    const interval = setInterval(recheckLocalFlag, 500);
    return () => clearInterval(interval);
  }, [segments, isAuthenticated, onboardingChecked, needsOnboarding]);

  // Routing effect
  useEffect(() => {
    if (isLoading) return;

    if (!isAuthenticated) {
      const inAuthGroup = segments[0] === 'sign-in';
      if (!inAuthGroup) {
        router.replace('/sign-in');
      }
      return;
    }

    if (!onboardingChecked) return;

    const inAuthGroup = segments[0] === 'sign-in';
    const inOnboarding = segments[0] === 'onboarding-wallet' || segments[0] === 'onboarding-biometrics';
    const inTabs = segments[0] === '(tabs)';

    console.log('[AuthGate] Routing:', { isAuthenticated, needsOnboarding, inAuthGroup, inOnboarding, inTabs, segment: segments[0] });

    if (isAuthenticated && inAuthGroup) {
      if (needsOnboarding) {
        router.replace('/onboarding-wallet');
      } else {
        router.replace('/(tabs)');
      }
    } else if (isAuthenticated && needsOnboarding && !inOnboarding && !inAuthGroup && !inTabs) {
      router.replace('/onboarding-wallet');
    }
  }, [isAuthenticated, isLoading, segments, onboardingChecked, needsOnboarding]);

  // While auth is loading, show black screen (no spinner, no text)
  if (isLoading) {
    return <View style={{ flex: 1, backgroundColor: '#000000' }} />;
  }

  return <>{children}</>;
}

function RootLayoutNav() {
  return (
    <ThemeProvider value={DarkTheme}>
      <AuthGate>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="sign-in" />
          <Stack.Screen name="onboarding-wallet" options={{ gestureEnabled: false }} />
          <Stack.Screen name="onboarding-biometrics" options={{ gestureEnabled: false }} />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="token/[id]" />
          <Stack.Screen name="holder/[id]" />
          <Stack.Screen name="notifications" />
          <Stack.Screen
            name="send"
            options={{
              presentation: 'transparentModal',
              animation: 'fade',
              gestureEnabled: false,
            }}
          />
          <Stack.Screen
            name="receive"
            options={{
              presentation: 'transparentModal',
              animation: 'fade',
              gestureEnabled: false,
            }}
          />
          <Stack.Screen
            name="deposit"
            options={{
              presentation: 'transparentModal',
              animation: 'fade',
              gestureEnabled: false,
            }}
          />
        </Stack>
      </AuthGate>
    </ThemeProvider>
  );
}

// Font families
const BODY_FONT = 'SFProRounded-Semibold';

(Text as any).defaultProps = (Text as any).defaultProps || {};
(Text as any).defaultProps.style = [
  { fontFamily: BODY_FONT },
  (Text as any).defaultProps.style,
];

(TextInput as any).defaultProps = (TextInput as any).defaultProps || {};
(TextInput as any).defaultProps.style = [
  { fontFamily: BODY_FONT },
  (TextInput as any).defaultProps.style,
];

export default function RootLayout() {
  const [fontsLoaded, fontLoadError] = useFonts({
    'SFProRounded-Semibold': require('../../assets/fonts/SFProRounded-Semibold.ttf'),
    'SFProRounded-Bold': require('../../assets/fonts/sf-pro-rounded-bold.ttf'),
  });

  const [splashDone, setSplashDone] = useState(false);

  const handleSplashDone = useCallback(() => {
    setSplashDone(true);
  }, []);

  // Splash sits as an overlay on TOP of the entire app.
  // Clerk, auth, fonts, everything loads underneath while the splash plays.
  // When splash finishes, it unmounts and reveals whatever is ready.
  // AuthGate shows a black screen if still loading, so no flicker.
  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      <ClerkProvider
        publishableKey={process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY!}
        tokenCache={tokenCache}
      >
        <ClerkLoaded>
          <QueryClientProvider client={queryClient}>
            <GestureHandlerRootView style={{ flex: 1 }}>
              <NativeKeyboardProvider>
                <StatusBar style="light" />
                <RootLayoutNav />
              </NativeKeyboardProvider>
            </GestureHandlerRootView>
          </QueryClientProvider>
        </ClerkLoaded>
      </ClerkProvider>

      {/* Splash overlay - sits on top of EVERYTHING, hides Clerk loading, auth checks, etc. */}
      {!splashDone && <AnimatedSplash onFinish={handleSplashDone} />}
    </View>
  );
}
