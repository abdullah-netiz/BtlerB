import type { Task } from '@butler/shared';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Bell, type BellMood } from './bell';
import { color, font } from './theme';
import { folderName, stateText } from './ui';

const ROW = 5;

const mood = ({ state }: Task): BellMood => (state === 'needs_input' ? 'ringing' : state === 'idle' ? 'still' : 'swaying');

/** The bells along the top of the board, one for each running task, with its room on a plate below. */
export function BellBoard({ tasks }: { tasks: Task[] }) {
  return (
    <View>
      <View style={styles.rail} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.bells}>
        {tasks.map((task) => (
          <Pressable
            key={task.id}
            onPress={() => router.push({ pathname: '/task/[id]', params: { id: task.id } })}
            accessibilityRole="button"
            accessibilityLabel={`${folderName(task.cwd)}: ${stateText[task.state]}`}
            style={({ pressed }) => [styles.place, pressed && { opacity: 0.7 }]}
          >
            <Bell mood={mood(task)} size={68} />
            <View style={[styles.plate, task.state === 'needs_input' && styles.lit]}>
              <Text style={styles.room} numberOfLines={1}>{folderName(task.cwd)}</Text>
            </View>
          </Pressable>
        ))}
        {/* The rest of the row, waiting for work */}
        {Array.from({ length: Math.max(0, ROW - tasks.length) }, (_, i) => (
          <View key={i} style={[styles.place, styles.unused]} importantForAccessibility="no-hide-descendants">
            <Bell mood="still" size={68} />
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { height: 9, backgroundColor: color.baizeDeep, borderBottomWidth: 1.5, borderBottomColor: color.baizeLight },
  bells: { flexGrow: 1, paddingHorizontal: 12, paddingBottom: 18, gap: 4 },
  place: { width: 92, alignItems: 'center', gap: 8 },
  unused: { opacity: 0.22 },
  plate: { alignSelf: 'stretch', marginHorizontal: 4, minHeight: 26, justifyContent: 'center', paddingHorizontal: 6, borderRadius: 3, backgroundColor: color.enamel },
  lit: { backgroundColor: color.brass },
  room: { fontFamily: font.bold, fontSize: 14, lineHeight: 18, color: color.ink, textAlign: 'center' },
});
