import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { DiscoveredModel } from '../types';

interface Props {
  visible: boolean;
  onClose: () => void;
  apiKey: string;
  models: DiscoveredModel[];
  plannerModel: string;
  visionModel: string;
  onDiscoverAndSave: (key: string) => Promise<void>;
  onSelectModels: (planner: string, vision: string) => void;
}

export const SettingsModal: React.FC<Props> = ({
  visible,
  onClose,
  apiKey,
  models,
  plannerModel,
  visionModel,
  onDiscoverAndSave,
  onSelectModels,
}) => {
  const [keyDraft, setKeyDraft] = useState(apiKey);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');

  const handleConnect = async () => {
    if (!keyDraft.trim()) return;
    setLoading(true);
    setStatus('');
    try {
      await onDiscoverAndSave(keyDraft.trim());
      setStatus('Connected! Active NVIDIA models loaded.');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Connection failed.');
    } finally {
      setLoading(false);
    }
  };

  const planners = models.filter((m) => m.role === 'planner');
  const visions = models.filter((m) => m.role === 'vision');

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>AI &amp; Browser Settings</Text>
            <TouchableOpacity onPress={onClose}>
              <Text style={styles.doneText}>Done</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            <View style={styles.card}>
              <Text style={styles.label}>
                NVIDIA NIM API Key {apiKey ? '• Connected ✓' : ''}
              </Text>
              <TextInput
                style={styles.input}
                value={keyDraft}
                onChangeText={setKeyDraft}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="nvapi-..."
                placeholderTextColor="#6B7280"
              />
              <TouchableOpacity
                style={[styles.primaryBtn, loading && styles.btnDisabled]}
                onPress={handleConnect}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryBtnText}>Save Key &amp; Discover Active Models</Text>
                )}
              </TouchableOpacity>
              {status ? <Text style={styles.statusText}>{status}</Text> : null}
            </View>

            {models.length > 0 && (
              <View style={styles.card}>
                <Text style={styles.label}>Planner Model ({planners.length} active)</Text>
                {planners.slice(0, 6).map((m) => (
                  <TouchableOpacity
                    key={m.id}
                    style={[
                      styles.modelRow,
                      plannerModel === m.id && styles.modelRowActive,
                    ]}
                    onPress={() => onSelectModels(m.id, visionModel)}
                  >
                    <Text style={styles.modelText}>{m.id}</Text>
                  </TouchableOpacity>
                ))}

                <Text style={[styles.label, { marginTop: 12 }]}>
                  Vision Model ({visions.length} active)
                </Text>
                {visions.slice(0, 6).map((m) => (
                  <TouchableOpacity
                    key={m.id}
                    style={[
                      styles.modelRow,
                      visionModel === m.id && styles.modelRowActive,
                    ]}
                    onPress={() => onSelectModels(plannerModel, m.id)}
                  >
                    <Text style={styles.modelText}>{m.id}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { flex: 1, backgroundColor: 'rgba(5,7,12,0.55)' },
  sheet: {
    backgroundColor: '#13161F',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 28,
    borderTopWidth: 1,
    borderColor: '#262B3D',
    maxHeight: '82%',
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#374151',
    alignSelf: 'center',
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  title: { color: '#F9FAFB', fontSize: 18, fontWeight: '700' },
  doneText: { color: '#818CF8', fontSize: 15, fontWeight: '600' },
  body: { gap: 14, paddingBottom: 16 },
  card: {
    backgroundColor: '#0E1118',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#262B3D',
    padding: 14,
    gap: 10,
  },
  label: { color: '#E5E7EB', fontSize: 13, fontWeight: '600' },
  input: {
    backgroundColor: '#1A1E2B',
    color: '#F9FAFB',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    borderWidth: 1,
    borderColor: '#2B3147',
  },
  primaryBtn: {
    backgroundColor: '#5B50F6',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  btnDisabled: { opacity: 0.5 },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  statusText: { color: '#93C5FD', fontSize: 12 },
  modelRow: {
    backgroundColor: '#1A1E2B',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#262B3D',
  },
  modelRowActive: {
    backgroundColor: 'rgba(91, 80, 246, 0.25)',
    borderColor: '#6366F1',
  },
  modelText: { color: '#F3F4F6', fontSize: 12 },
});
