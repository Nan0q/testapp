import { View, Text, ScrollView, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { ChevronLeft, TrendingUp, Coins, AlertCircle, CheckCircle } from 'lucide-react-native';
import { useState } from 'react';

interface Notification {
  id: string;
  type: 'price_alert' | 'new_coin' | 'system' | 'success';
  title: string;
  message: string;
  time: string;
  read: boolean;
}

// Mock notifications data - empty by default
const mockNotifications: Notification[] = [];

function NotificationIcon({ type }: { type: Notification['type'] }) {
  const iconProps = { size: 20, strokeWidth: 2 };

  switch (type) {
    case 'price_alert':
      return <TrendingUp {...iconProps} color="#34c759" />;
    case 'new_coin':
      return <Coins {...iconProps} color="#ff9f0a" />;
    case 'success':
      return <CheckCircle {...iconProps} color="#34c759" />;
    case 'system':
    default:
      return <AlertCircle {...iconProps} color="#007aff" />;
  }
}

function NotificationItem({ notification }: { notification: Notification }) {
  return (
    <Pressable
      className="flex-row items-start py-4 px-5 active:bg-white/5"
      style={{
        backgroundColor: notification.read ? 'transparent' : 'rgba(52, 199, 89, 0.05)',
      }}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          backgroundColor: '#18171c',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <NotificationIcon type={notification.type} />
      </View>
      <View className="flex-1 ml-3">
        <View className="flex-row items-center justify-between">
          <Text style={{ color: '#fff', fontSize: 16, fontWeight: '600', letterSpacing: -0.3 , fontFamily: 'SFProRounded-Semibold'}}>
            {notification.title}
          </Text>
          <Text style={{ color: '#8e8e93', fontSize: 13 , fontFamily: 'SFProRounded-Semibold'}}>{notification.time}</Text>
        </View>
        <Text style={{ color: '#8e8e93', fontSize: 14, marginTop: 4, lineHeight: 20 , fontFamily: 'SFProRounded-Semibold'}}>
          {notification.message}
        </Text>
      </View>
      {!notification.read && (
        <View
          style={{
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: '#34c759',
            marginLeft: 8,
            marginTop: 6,
          }}
        />
      )}
    </Pressable>
  );
}

export default function NotificationsScreen() {
  const [notifications] = useState<Notification[]>(mockNotifications);
  const unreadCount = notifications.filter(n => !n.read).length;

  return (
    <View className="flex-1 bg-black">
      <SafeAreaView className="flex-1" edges={['top']}>
        {/* Header */}
        <View className="px-5 pt-2 pb-4 flex-row items-center">
          <Pressable
            onPress={() => router.back()}
            className="w-10 h-10 rounded-full items-center justify-center active:opacity-60"
            style={{ backgroundColor: '#18171c' }}
          >
            <ChevronLeft size={24} color="#fff" />
          </Pressable>
          <Text style={{ color: '#fff', fontSize: 20, fontWeight: '700', marginLeft: 12, letterSpacing: -0.5 , fontFamily: 'SFProRounded-Semibold'}}>
            Notifications
          </Text>
          {unreadCount > 0 && (
            <View
              style={{
                backgroundColor: '#34c759',
                paddingHorizontal: 8,
                paddingVertical: 2,
                borderRadius: 10,
                marginLeft: 8,
              }}
            >
              <Text style={{ color: '#000', fontSize: 12, fontWeight: '700' , fontFamily: 'SFProRounded-Semibold'}}>{unreadCount}</Text>
            </View>
          )}
        </View>

        {/* Notifications List */}
        <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
          {notifications.length > 0 ? (
            notifications.map((notification) => (
              <NotificationItem key={notification.id} notification={notification} />
            ))
          ) : (
            <View className="flex-1 items-center justify-center py-20">
              <Text style={{ color: '#8e8e93', fontSize: 16 , fontFamily: 'SFProRounded-Semibold'}}>No notifications yet</Text>
            </View>
          )}
          <View className="h-24" />
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
