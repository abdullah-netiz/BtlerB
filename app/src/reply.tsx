import { type ReactNode, useMemo } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { type Block, parseBlocks, parseInline } from './markdown';
import { color, font } from './theme';

function Inline({ text }: { text: string }): ReactNode {
  return parseInline(text).map((part, i) => {
    switch (part.type) {
      case 'code': return <Text key={i} style={styles.code}>{part.text}</Text>;
      case 'bold': return <Text key={i} style={styles.bold}>{part.text}</Text>;
      case 'italic': return <Text key={i} style={styles.italic}>{part.text}</Text>;
      case 'link': return <Text key={i} style={styles.link} accessibilityRole="link" onPress={() => void Linking.openURL(part.url).catch(() => {})}>{part.text}</Text>;
      default: return part.text;
    }
  });
}

function BlockView({ block }: { block: Block }) {
  switch (block.type) {
    case 'heading':
      return <Text style={styles.heading} selectable accessibilityRole="header"><Inline text={block.text} /></Text>;
    case 'code':
      return (
        <ScrollView horizontal style={styles.block} contentContainerStyle={styles.blockBody}>
          <Text style={styles.blockText} selectable>{block.text}</Text>
        </ScrollView>
      );
    case 'item':
      return (
        <View style={[styles.item, { paddingLeft: block.depth * 18 }]}>
          <Text style={styles.marker}>{block.marker}</Text>
          <Text style={[styles.text, styles.itemText]} selectable><Inline text={block.text} /></Text>
        </View>
      );
    case 'table':
      return (
        <View style={styles.table}>
          {block.rows.map((row, i) => (
            <View key={i} style={styles.tableRow}>
              {row.map((cell, j) => (
                <Text key={j} style={[styles.text, j === 0 ? styles.bold : styles.cell]} selectable>
                  {j > 0 && block.head[j] ? <Text style={styles.cellName}>{block.head[j]}: </Text> : null}
                  <Inline text={cell} />
                </Text>
              ))}
            </View>
          ))}
        </View>
      );
    case 'rule':
      return <View style={styles.rule} />;
    case 'text':
      return <Text style={styles.text} selectable><Inline text={block.text} /></Text>;
  }
}

/** Shows an agent's reply. Agents write Markdown. */
export function Markdown({ text }: { text: string }) {
  const blocks = useMemo(() => parseBlocks(text), [text]);
  return <View style={styles.body}>{blocks.map((block, i) => <BlockView key={i} block={block} />)}</View>;
}

const styles = StyleSheet.create({
  body: { gap: 12 },
  text: { fontFamily: font.regular, fontSize: 19, lineHeight: 27, color: color.ink },
  bold: { fontFamily: font.bold },
  italic: { fontFamily: font.italic },
  link: { color: color.baize, fontFamily: font.medium, textDecorationLine: 'underline' },
  code: { fontFamily: font.terminal, fontSize: 16, backgroundColor: '#E3ECE7' },
  heading: { fontFamily: font.sign, fontSize: 23, lineHeight: 29, color: color.baize, marginTop: 6 },
  block: { backgroundColor: color.ink, borderRadius: 6 },
  blockBody: { padding: 14 },
  blockText: { fontFamily: font.terminal, fontSize: 14, lineHeight: 20, color: '#DCE8E1' },
  item: { flexDirection: 'row', gap: 10 },
  marker: { fontFamily: font.bold, fontSize: 19, lineHeight: 27, color: color.baize, minWidth: 14 },
  itemText: { flex: 1 },
  table: { borderTopWidth: 1, borderTopColor: color.rule },
  tableRow: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.rule },
  cell: { fontSize: 17, lineHeight: 23 },
  cellName: { color: color.muted },
  rule: { height: 1, backgroundColor: color.rule, marginVertical: 4 },
});
