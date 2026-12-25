import { isFinished, type Task, type TaskState } from '@butler/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useButler } from '../butler';
import { color, font } from '../theme';
import { Bell, Button, folderName, Header, IconButton, stateText, statusText } from '../ui';

// What needs the user comes first, what is over comes last.
const ORDER: Record<TaskState, number> = { needs_input: 0, idle: 1, working: 2, starting: 2, exited: 3, stopped: 3 };

function summary(tasks: Task[]): string {
  const count = (state: TaskState) => tasks.filter((task) => task.state === state).length;
  const waiting = count('needs_input');
  if (waiting) return waiting === 1 ? '1 task needs you' : `${waiting} tasks need you`;
  const working = count('working') + count('starting');
  return working ? `${working} working, nothing needs you` : 'Nothing is running';
}

function Row({ task }: { task: Task }) {
  const ringing = task.state === 'needs_input';
  const over = isFinished(task.state);
  const state = task.exitCode ? `Ended with error ${task.exitCode}` : stateText[task.state];
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/task/[id]', params: { id: task.id } })}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, ringing && styles.ringing, pressed && { backgroundColor: color.rule }]}
    >
      <Bell ringing={ringing} />
      <View style={styles.rowText}>
        <Text style={[styles.prompt, over && { color: color.muted }]} numberOfLines={2}>{task.prompt || 'New conversation'}</Text>
        <Text style={styles.meta} numberOfLines={1}>
          <Text style={!over && styles.state}>{state}</Text> in {folderName(task.cwd)}
        </Text>
      </View>
    </Pressable>
  );
}

export default function Board() {
  const { computer, status, tasks, forget } = useButler();
  const { bottom } = useSafeAreaInsets();
  const [menu, setMenu] = useState(false);
  const online = status === 'online';
  const sorted = [...(tasks ?? [])].sort((a, b) => ORDER[a.state] - ORDER[b.state] || b.updatedAt - a.updatedAt);

  return (
    <View style={styles.fill}>
      <Header
        title={computer?.computer ?? ''}
        subtitle={online && tasks ? summary(tasks) : statusText[online ? 'connecting' : status]}
        right={<IconButton icon={menu ? 'close' : 'cog-outline'} label={menu ? 'Close settings' : 'Settings'} onPress={() => setMenu(!menu)} />}
      />
      {(menu || status === 'rejected') && (
        <View style={styles.menu}>
          <Text style={styles.meta}>Disconnecting removes the key from this phone. To block a lost phone, run “butler unpair” on your computer.</Text>
          <Button kind="quiet" label="Disconnect this computer" onPress={() => void forget()} />
        </View>
      )}
      <FlatList
        data={sorted}
        keyExtractor={(task) => task.id}
        renderItem={({ item }) => <Row task={item} />}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          tasks ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>Give Butler something to do</Text>
              <Text style={styles.emptyText}>Start a coding agent in one of your projects. You will see it here, and its bell rings when it needs you.</Text>
            </View>
          ) : undefined
        }
      />
      <View style={[styles.footer, { paddingBottom: bottom + 12 }]}>
        <Button label="New task" disabled={!online} onPress={() => router.push('/new')} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { flexGrow: 1 },
  row: { flexDirection: 'row', gap: 14, paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: color.rule },
  ringing: { backgroundColor: color.brassSoft },
  rowText: { flex: 1, gap: 2 },
  prompt: { fontFamily: font.medium, fontSize: 19, lineHeight: 24, color: color.ink },
  meta: { fontFamily: font.regular, fontSize: 16, lineHeight: 21, color: color.muted },
  state: { fontFamily: font.bold, color: color.baize },
  menu: { padding: 16, gap: 12, borderBottomWidth: 1, borderBottomColor: color.rule },
  empty: { padding: 20, paddingTop: 40, gap: 6 },
  emptyTitle: { fontFamily: font.bold, fontSize: 23, color: color.ink },
  emptyText: { fontFamily: font.regular, fontSize: 18, lineHeight: 25, color: color.muted },
  footer: { paddingHorizontal: 16, paddingTop: 12 },
});
