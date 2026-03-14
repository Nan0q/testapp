import { useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { X, Plus, ChevronDown, ChevronUp, Globe, Twitter } from 'lucide-react-native';
import { router } from 'expo-router';
import { useTheme } from '@/lib/theme-store';

export default function CreateScreen() {
  const { colors } = useTheme();
  const [name, setName] = useState('');
  const [ticker, setTicker] = useState('');
  const [description, setDescription] = useState('');
  const [initialBuy, setInitialBuy] = useState<string | null>(null);
  const [customAmount, setCustomAmount] = useState('');
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [twitterUrl, setTwitterUrl] = useState('');

  const buyOptions = ['0.1', '0.5', '1', '2', 'Custom'];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaView className="flex-1" edges={['top']}>
        {/* Header */}
        <View className="flex-row items-center justify-between px-5 py-3">
          <Pressable
            onPress={() => router.back()}
            style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={20} color={colors.textSecondary} strokeWidth={1.5} />
          </Pressable>
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: 17, letterSpacing: -0.4 , fontFamily: 'SFProRounded-Bold'}}>New Coin</Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView className="flex-1 px-5" showsVerticalScrollIndicator={false}>
          {/* Image Upload */}
          <Pressable className="self-center my-8 active:opacity-70">
            <View
              style={{
                width: 120,
                height: 120,
                borderRadius: 28,
                borderWidth: 2,
                borderStyle: 'dashed',
                borderColor: colors.border,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Plus size={32} color={colors.textTertiary} strokeWidth={1.5} />
            </View>
          </Pressable>

          {/* Form Fields */}
          <View className="mb-4">
            <TextInput
              style={{
                backgroundColor: colors.card,
                borderRadius: 14,
                paddingHorizontal: 16,
                paddingVertical: 16,
                color: colors.text,
                fontSize: 17,
                letterSpacing: -0.4,
               fontFamily: 'SFProRounded-Semibold'}}
              placeholder="Name"
              placeholderTextColor={colors.textSecondary}
              value={name}
              onChangeText={setName}
            />
          </View>

          <View className="mb-4">
            <TextInput
              style={{
                backgroundColor: colors.card,
                borderRadius: 14,
                paddingHorizontal: 16,
                paddingVertical: 16,
                color: colors.text,
                fontSize: 17,
                letterSpacing: -0.4,
               fontFamily: 'SFProRounded-Semibold'}}
              placeholder="Ticker"
              placeholderTextColor={colors.textSecondary}
              value={ticker}
              onChangeText={setTicker}
              autoCapitalize="characters"
            />
          </View>

          <View className="mb-6">
            <TextInput
              style={{
                backgroundColor: colors.card,
                borderRadius: 14,
                paddingHorizontal: 16,
                paddingVertical: 16,
                color: colors.text,
                fontSize: 17,
                letterSpacing: -0.4,
                height: 120,
                textAlignVertical: 'top',
               fontFamily: 'SFProRounded-Semibold'}}
              placeholder="Description"
              placeholderTextColor={colors.textSecondary}
              value={description}
              onChangeText={setDescription}
              multiline
              numberOfLines={4}
            />
          </View>

          {/* Initial Buy */}
          <View className="mb-6">
            <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '600', marginBottom: 12, letterSpacing: 0.5, textTransform: 'uppercase' , fontFamily: 'SFProRounded-Semibold'}}>Initial Buy (Optional)</Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              {buyOptions.map((option, index) => (
                <Pressable
                  key={option}
                  onPress={() => {
                    if (option === initialBuy) {
                      setInitialBuy(null);
                      if (option === 'Custom') setCustomAmount('');
                    } else {
                      setInitialBuy(option);
                    }
                  }}
                  style={{
                    flex: 1,
                    borderRadius: 12,
                    paddingVertical: 12,
                    marginLeft: index > 0 ? 8 : 0,
                    backgroundColor: initialBuy === option ? colors.primary : colors.card,
                    alignItems: 'center',
                  }}
                >
                  <Text style={{ color: initialBuy === option ? colors.background : colors.text, fontWeight: '600', fontSize: 15, letterSpacing: -0.2 , fontFamily: 'SFProRounded-Semibold'}}>
                    {option === 'Custom' ? 'Custom' : `${option}`}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* Custom Amount Input */}
            {initialBuy === 'Custom' && (
              <View style={{ marginTop: 12 }}>
                <View style={{ backgroundColor: colors.card, borderRadius: 14, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 }}>
                  <TextInput
                    style={{
                      flex: 1,
                      paddingVertical: 16,
                      color: colors.text,
                      fontSize: 17,
                      letterSpacing: -0.4,
                     fontFamily: 'SFProRounded-Semibold'}}
                    placeholder="Enter amount"
                    placeholderTextColor={colors.textSecondary}
                    value={customAmount}
                    onChangeText={setCustomAmount}
                    keyboardType="decimal-pad"
                  />
                  <Text style={{ color: colors.textSecondary, fontSize: 17, fontWeight: '500', letterSpacing: -0.4 , fontFamily: 'SFProRounded-Semibold'}}>SOL</Text>
                </View>
              </View>
            )}
          </View>

          {/* More Options */}
          <Pressable
            onPress={() => setShowMoreOptions(!showMoreOptions)}
            className="mb-4 active:opacity-60"
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ color: colors.textSecondary, fontSize: 15, letterSpacing: -0.2, marginRight: 4 , fontFamily: 'SFProRounded-Semibold'}}>More options</Text>
            {showMoreOptions ? (
              <ChevronUp size={18} color={colors.textSecondary} strokeWidth={1.5} />
            ) : (
              <ChevronDown size={18} color={colors.textSecondary} strokeWidth={1.5} />
            )}
          </Pressable>

          {/* Website and Twitter Links */}
          {showMoreOptions && (
            <View className="mb-6">
              <View className="mb-4">
                <View style={{ backgroundColor: colors.card, borderRadius: 14, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 }}>
                  <Globe size={20} color={colors.textSecondary} strokeWidth={1.5} />
                  <TextInput
                    style={{
                      flex: 1,
                      paddingHorizontal: 12,
                      paddingVertical: 16,
                      color: colors.text,
                      fontSize: 17,
                      letterSpacing: -0.4,
                     fontFamily: 'SFProRounded-Semibold'}}
                    placeholder="Website URL"
                    placeholderTextColor={colors.textSecondary}
                    value={websiteUrl}
                    onChangeText={setWebsiteUrl}
                    autoCapitalize="none"
                    keyboardType="url"
                  />
                </View>
              </View>

              <View>
                <View style={{ backgroundColor: colors.card, borderRadius: 14, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 }}>
                  <Twitter size={20} color={colors.textSecondary} strokeWidth={1.5} />
                  <TextInput
                    style={{
                      flex: 1,
                      paddingHorizontal: 12,
                      paddingVertical: 16,
                      color: colors.text,
                      fontSize: 17,
                      letterSpacing: -0.4,
                     fontFamily: 'SFProRounded-Semibold'}}
                    placeholder="Twitter URL"
                    placeholderTextColor={colors.textSecondary}
                    value={twitterUrl}
                    onChangeText={setTwitterUrl}
                    autoCapitalize="none"
                    keyboardType="url"
                  />
                </View>
              </View>
            </View>
          )}

          <View className="h-4" />
        </ScrollView>

        {/* Launch Button */}
        <View className="px-5 pb-4">
          <Pressable
            style={{ backgroundColor: '#fff', borderRadius: 14, paddingVertical: 16, alignItems: 'center' }}
            className="active:opacity-80"
          >
            <Text style={{ color: '#000', fontWeight: '600', fontSize: 17, letterSpacing: -0.4 , fontFamily: 'SFProRounded-Bold'}}>Launch</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}
