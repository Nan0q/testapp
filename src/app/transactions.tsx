import { View, Text, ScrollView, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft, ArrowUpRight, ArrowDownLeft } from 'lucide-react-native';
import { router } from 'expo-router';

// Empty for now - will be populated with real transactions
const transactions: { id: string; type: 'buy' | 'sell'; token: string; amount: string; value: string; time: string }[] = [];

export default function TransactionsScreen() {
  return (
    <View className="flex-1 bg-black">
      <SafeAreaView className="flex-1" edges={['top']}>
        {/* Header */}
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 }}>
          <Pressable
            onPress={() => router.back()}
            style={{ width: 36, height: 40, alignItems: 'flex-start', justifyContent: 'center' }}
            className="active:opacity-60"
          >
            <ChevronLeft size={28} color="#fff" strokeWidth={1.5} />
          </Pressable>
          <Text style={{ color: '#fff', fontSize: 18, fontWeight: '600', letterSpacing: -0.4, flex: 1, textAlign: 'center', marginRight: 36 , fontFamily: 'SFProRounded-Semibold'}}>
            Transactions
          </Text>
        </View>

        <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
          {transactions.length === 0 ? (
            <View style={{ alignItems: 'center', justifyContent: 'center', paddingTop: 100 }}>
              <Text style={{ color: '#8e8e93', fontSize: 17, letterSpacing: -0.4 , fontFamily: 'SFProRounded-Semibold'}}>No transactions yet</Text>
            </View>
          ) : (
            <View style={{ paddingHorizontal: 16 }}>
              {transactions.map((tx) => (
                <Pressable
                  key={tx.id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingVertical: 14,
                    borderBottomWidth: 1,
                    borderBottomColor: '#18171c',
                  }}
                  className="active:opacity-60"
                >
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 20,
                      backgroundColor: tx.type === 'buy' ? 'rgba(52, 199, 89, 0.15)' : 'rgba(255, 69, 58, 0.15)',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {tx.type === 'buy' ? (
                      <ArrowDownLeft size={20} color="#34c759" strokeWidth={2} />
                    ) : (
                      <ArrowUpRight size={20} color="#ff453a" strokeWidth={2} />
                    )}
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={{ color: '#fff', fontSize: 16, fontWeight: '600', letterSpacing: -0.3 , fontFamily: 'SFProRounded-Semibold'}}>
                      {tx.type === 'buy' ? 'Bought' : 'Sold'} {tx.token}
                    </Text>
                    <Text style={{ color: '#8e8e93', fontSize: 13, marginTop: 2 , fontFamily: 'SFProRounded-Semibold'}}>{tx.time}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ color: tx.type === 'buy' ? '#34c759' : '#ff453a', fontSize: 15, fontWeight: '600', letterSpacing: -0.3 , fontFamily: 'SFProRounded-Semibold'}}>
                      {tx.amount}
                    </Text>
                    <Text style={{ color: '#8e8e93', fontSize: 13, marginTop: 2 , fontFamily: 'SFProRounded-Semibold'}}>{tx.value}</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          )}
          <View className="h-24" />
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
