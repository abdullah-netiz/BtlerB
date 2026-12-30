import { Alegreya_700Bold } from '@expo-google-fonts/alegreya';
import { AlegreyaSans_400Regular, AlegreyaSans_400Regular_Italic, AlegreyaSans_500Medium, AlegreyaSans_700Bold } from '@expo-google-fonts/alegreya-sans';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ButlerProvider, useButler } from '../butler';
import { color } from '../theme';

function Screens() {
  const { computer } = useButler();
  const [loaded, failed] = useFonts({ Alegreya_700Bold, AlegreyaSans_400Regular, AlegreyaSans_400Regular_Italic, AlegreyaSans_500Medium, AlegreyaSans_700Bold });
  if (computer === undefined || !(loaded || failed)) return <View style={{ flex: 1, backgroundColor: color.baize }} />;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.enamel } }}>
      <Stack.Protected guard={computer !== null}>
        <Stack.Screen name="index" />
        <Stack.Screen name="new" />
        <Stack.Screen name="task/[id]" />
      </Stack.Protected>
      <Stack.Protected guard={computer === null}>
        <Stack.Screen name="pair" />
      </Stack.Protected>
    </Stack>
  );
}

export default function Layout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <KeyboardProvider>
        <ButlerProvider>
          <Screens />
        </ButlerProvider>
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}
