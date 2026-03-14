import React from 'react';
import { View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';

interface IconBadgeProps {
  icon: LucideIcon;
  size?: number;
  iconSize?: number;
  iconColor?: string;
  badgeColor?: string;
}

export function IconBadge({
  icon: Icon,
  size = 44,
  iconSize = 24,
  iconColor = '#4ade80',
  badgeColor = '#1a1a1a',
}: IconBadgeProps) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: 14,
        backgroundColor: badgeColor,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon
        size={iconSize}
        color={iconColor}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </View>
  );
}
