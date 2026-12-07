import React from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Linking,
} from 'react-native';
import { VideoArtifact } from '../types';

interface Props {
  serverUrl: string;
  videos: VideoArtifact[];
  onRefresh: () => void;
}

export const VideosScreen: React.FC<Props> = ({ serverUrl, videos, onRefresh }) => {
  const handleDownload = (video: VideoArtifact) => {
    const cleanBase = serverUrl.replace(/\/$/, '');
    Linking.openURL(`${cleanBase}/api/videos/${video.id}/download`);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Generated Videos</Text>
        <TouchableOpacity onPress={onRefresh} style={styles.refreshBtn}>
          <Text style={styles.refreshText}>Refresh</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={videos}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Text style={styles.empty}>
            No videos yet. Open the AI Agent on the Browser tab to generate continuous Google Flow
            videos in the background.
          </Text>
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.cardTop}>
              <Text style={[styles.badge, item.isFinal ? styles.badgeFinal : styles.badgeClip]}>
                {item.isFinal ? 'FINAL STITCHED' : `CLIP #${item.clipIndex ?? '?'}`}
              </Text>
              {item.durationSec ? (
                <Text style={styles.duration}>{item.durationSec.toFixed(1)}s</Text>
              ) : null}
            </View>
            <Text style={styles.filename}>{item.filename}</Text>
            <TouchableOpacity style={styles.dlBtn} onPress={() => handleDownload(item)}>
              <Text style={styles.dlBtnText}>Download MP4</Text>
            </TouchableOpacity>
          </View>
        )}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#09090b' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderColor: '#27272a',
  },
  title: { color: '#fafafa', fontSize: 18, fontWeight: '700' },
  refreshBtn: {
    backgroundColor: '#1e1e24',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  refreshText: { color: '#93c5fd', fontSize: 13, fontWeight: '600' },
  list: { padding: 16, gap: 12 },
  empty: { color: '#71717a', fontSize: 14, textAlign: 'center', marginTop: 40, lineHeight: 20 },
  card: {
    backgroundColor: '#121216',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#27272a',
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  badge: {
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  badgeFinal: { backgroundColor: '#14532d', color: '#86efac' },
  badgeClip: { backgroundColor: '#1e3a8a', color: '#93c5fd' },
  duration: { color: '#a1a1aa', fontSize: 12 },
  filename: { color: '#fafafa', fontSize: 14, fontWeight: '600', marginBottom: 10 },
  dlBtn: {
    backgroundColor: '#2563eb',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  dlBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
});
