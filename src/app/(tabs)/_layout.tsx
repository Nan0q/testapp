import React from 'react';
import { Tabs } from 'expo-router';
import { Search, User, Wallet, Plus } from 'lucide-react-native';
import { View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/lib/theme-store';
import Svg, { Path } from 'react-native-svg';

// Custom Home icon with door cutout (doesn't fill the door area)
function HomeIconWithDoor({ size, color, focused }: { size: number; color: string; focused: boolean }) {
  if (focused) {
    // Filled home with door cutout - use clip path approach
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        {/* Left side of house (excluding door) */}
        <Path
          d="M3 10.5L12 3L21 10.5V20C21 20.5304 20.7893 21.0391 20.4142 21.4142C20.0391 21.7893 19.5304 22 19 22H15V12H9V22H5C4.46957 22 3.96086 21.7893 3.58579 21.4142C3.21071 21.0391 3 20.5304 3 20V10.5Z"
          fill={color}
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Door outline only */}
        <Path
          d="M9 22V12H15V22"
          fill="transparent"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    );
  }
  // Outline version when not focused
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3 10.5L12 3L21 10.5V20C21 20.5304 20.7893 21.0391 20.4142 21.4142C20.0391 21.7893 19.5304 22 19 22H5C4.46957 22 3.96086 21.7893 3.58579 21.4142C3.21071 21.0391 3 20.5304 3 20V10.5Z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M9 22V12H15V22"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

// Custom Wallet icon using the Lucide design but with proper fill
function WalletIconCustom({ size, color, focused }: { size: number; color: string; focused: boolean }) {
  if (focused) {
    // Filled wallet - matches Lucide Wallet design
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        {/* Main wallet body */}
        <Path
          d="M19 7V4C19 3.46957 18.7893 2.96086 18.4142 2.58579C18.0391 2.21071 17.5304 2 17 2H5C4.46957 2 3.96086 2.21071 3.58579 2.58579C3.21071 2.96086 3 3.46957 3 4V20C3 20.5304 3.21071 21.0391 3.58579 21.4142C3.96086 21.7893 4.46957 22 5 22H19C19.5304 22 20.0391 21.7893 20.4142 21.4142C20.7893 21.0391 21 20.5304 21 20V9C21 8.46957 20.7893 7.96086 20.4142 7.58579C20.0391 7.21071 19.5304 7 19 7Z"
          fill={color}
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Card notch cutout */}
        <Path
          d="M3 7H21"
          stroke={color}
          strokeWidth={2}
        />
        {/* Circle indicator - dark cutout */}
        <Path
          d="M16 14C16.5523 14 17 13.5523 17 13C17 12.4477 16.5523 12 16 12C15.4477 12 15 12.4477 15 13C15 13.5523 15.4477 14 16 14Z"
          fill="#000000"
        />
      </Svg>
    );
  }
  // Outline version - standard Lucide Wallet
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M19 7V4C19 3.46957 18.7893 2.96086 18.4142 2.58579C18.0391 2.21071 17.5304 2 17 2H5C4.46957 2 3.96086 2.21071 3.58579 2.58579C3.21071 2.96086 3 3.46957 3 4V20C3 20.5304 3.21071 21.0391 3.58579 21.4142C3.96086 21.7893 4.46957 22 5 22H19C19.5304 22 20.0391 21.7893 20.4142 21.4142C20.7893 21.0391 21 20.5304 21 20V9C21 8.46957 20.7893 7.96086 20.4142 7.58579C20.0391 7.21071 19.5304 7 19 7Z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M3 7H21"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Path
        d="M16 14H16.01"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

// Tab icon that fills when focused (for Search, Profile)
function TabBarIconFilled({ icon: Icon, color, focused }: { icon: typeof Search; color: string; focused: boolean }) {
  return (
    <View className="items-center justify-center">
      {/* White indicator bar above icon when focused */}
      {focused && (
        <View
          style={{
            position: 'absolute',
            top: -12,
            width: 20,
            height: 4,
            borderRadius: 2,
            backgroundColor: '#FFFFFF',
          }}
        />
      )}
      <Icon
        size={24}
        color={focused ? '#FFFFFF' : color}
        strokeWidth={focused ? 2.5 : 2}
        fill={focused ? '#FFFFFF' : 'transparent'}
      />
    </View>
  );
}

export default function TabLayout() {
  const { colors } = useTheme();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.tabBarBackground,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 85,
          paddingTop: 8,
          paddingBottom: 20,
        },
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.textTertiary,
        tabBarShowLabel: false,
      }}
      screenListeners={{
        tabPress: () => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, focused }) => (
            <View className="items-center justify-center">
              {/* White indicator bar above icon when focused */}
              {focused && (
                <View
                  style={{
                    position: 'absolute',
                    top: -12,
                    width: 20,
                    height: 4,
                    borderRadius: 2,
                    backgroundColor: '#FFFFFF',
                  }}
                />
              )}
              <HomeIconWithDoor size={24} color={focused ? '#FFFFFF' : color} focused={focused} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: 'Search',
          tabBarIcon: ({ color, focused }) => (
            <TabBarIconFilled icon={Search} color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="create"
        options={{
          title: 'Create',
          tabBarIcon: ({ focused }) => (
            <View style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: '#FFFFFF',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              <Plus size={22} color="#000000" strokeWidth={2.5} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="wallet"
        options={{
          title: 'Wallet',
          tabBarIcon: ({ color, focused }) => (
            <View className="items-center justify-center">
              {/* White indicator bar above icon when focused */}
              {focused && (
                <View
                  style={{
                    position: 'absolute',
                    top: -12,
                    width: 20,
                    height: 4,
                    borderRadius: 2,
                    backgroundColor: '#FFFFFF',
                  }}
                />
              )}
              <WalletIconCustom size={24} color={focused ? '#FFFFFF' : color} focused={focused} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, focused }) => (
            <TabBarIconFilled icon={User} color={color} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="two"
        options={{
          href: null,
        }}
      />
    </Tabs>
  );
}
