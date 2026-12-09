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
  const [showKey, setShowKey] = useState(false);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');

  const handleConnect = async () => {
    if (!keyDraft.trim()) return;
    setLoading(true);
    setStatus('');
    try {
      await onDiscoverAndSave(keyDraft.trim());
      setStatus('Connected! Active NVIDIA models discovered.');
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
            <TouchableOpacity style={styles.donePill} onPress={onClose}>
              <Text style={styles.doneText}>Done</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {/* NVIDIA API Key Card */}
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardTitle}>NVIDIA NIM API Key</Text>
                <View style={[styles.connBadge, apiKey ? styles.connOn : styles.connOff]}>
                  <View style={[styles.connDot, apiKey ? styles.dotGreen : styles.dotAmber]} />
                  <Text style={[styles.connText, apiKey ? styles.textGreen : styles.textAmber]}>
                    {apiKey ? 'Connected' : 'Not Set'}
                  </Text>
                </View>
              </View>

              <View style={styles.keyInputWrap}>
                <TextInput
                  style={styles.keyInput}
                  value={keyDraft}
                  onChangeText={setKeyDraft}
                  secureTextEntry={!showKey}
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="nvapi-..."
                  placeholderTextColor="#6B7280"
                />
                <TouchableOpacity
                  style={styles.eyeBtn}
                  onPress={() => setShowKey((v) => !v)}
                >
                  <Text style={styles.eyeText}>{showKey ? 'Hide' : 'Show'}</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={[styles.primaryBtn, loading && styles.btnDisabled]}
                onPress={handleConnect}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryBtnText}>✦ Discover Active Models</Text>
                )}
              </TouchableOpacity>
              {status ? <Text style={styles.statusText}>{status}</Text> : null}
            </View>

            {/* Active Models Card */}
            {models.length > 0 && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Active Models</Text>
                <Text style={styles.cardSub}>
                  Choose models for planning and visual analysis
                </Text>

                {planners.slice(0, 5).map((m) => {
                  const active = plannerModel === m.id;
                  return (
                    <TouchableOpacity
                      key={m.id}
                      style={[styles.modelCard, active && styles.modelCardActive]}
                      onPress={() => onSelectModels(m.id, visionModel)}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.modelId} numberOfLines={1}>
                          {m.id}
                        </Text>
                        <Text style={styles.modelDesc}>Reasoning &amp; browser planning</Text>
                      </View>
                      <View style={styles.rolePill}>
                        <Text style={styles.rolePillText}>Planner</Text>
                      </View>
                      <View style={[styles.radio, active && styles.radioActive]}>
                        {active && <Text style={styles.check}>✓</Text>}
                      </View>
                    </TouchableOpacity>
                  );
                })}

                {visions.slice(0, 4).map((m) => {
                  const active = visionModel === m.id;
                  return (
                    <TouchableOpacity
                      key={m.id}
                      style={[styles.modelCard, active && styles.modelCardActive]}
                      onPress={() => onSelectModels(plannerModel, m.id)}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.modelId} numberOfLines={1}>
                          {m.id}
                        </Text>
                        <Text style={styles.modelDesc}>Multimodal visual QA</Text>
                      </View>
                      <View style={styles.rolePill}>
                        <Text style={styles.rolePillText}>Vision</Text>
                      </View>
                      <View style={[styles.radio, active && styles.radioActive]}>
                        {active && <Text style={styles.check}>✓</Text>}
                      </View>
                    </TouchableOpacity>
                  );
                })}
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
  backdrop: { flex: 1, backgroundColor: 'rgba(5,7,12,0.6)' },
  sheet: {
    backgroundColor: '#13161F',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 28,
    borderTopWidth: 1,
    borderColor: '#262B3D',
    maxHeight: '86%',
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
    marginBottom: 16,
  },
  title: { color: '#F9FAFB', fontSize: 19, fontWeight: '700' },
  donePill: {
    backgroundColor: '#5B50F6',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  doneText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  body: { gap: 16, paddingBottom: 18 },
  card: {
    backgroundColor: '#0E1118',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#262B3D',
    padding: 15,
    gap: 11,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTitle: { color: '#F9FAFB', fontSize: 15, fontWeight: '700' },
  cardSub: { color: '#9CA3AF', fontSize: 12, marginTop: -6, marginBottom: 4 },
  connBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    gap: 5,
  },
  connOn: { backgroundColor: 'rgba(34,197,94,0.12)', borderColor: 'rgba(34,197,94,0.4)' },
  connOff: { backgroundColor: 'rgba(245,158,11,0.12)', borderColor: 'rgba(245,158,11,0.4)' },
  connDot: { width: 6, height: 6, borderRadius: 3 },
  dotGreen: { backgroundColor: '#22C55E' },
  dotAmber: { backgroundColor: '#F59E0B' },
  connText: { fontSize: 11, fontWeight: '600' },
  textGreen: { color: '#4ADE80' },
  textAmber: { color: '#FBBF24' },
  keyInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1A1E2B',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#2B3147',
    paddingHorizontal: 12,
  },
  keyInput: {
    flex: 1,
    color: '#F9FAFB',
    paddingVertical: 11,
    fontSize: 14,
  },
  eyeBtn: { paddingLeft: 10, paddingVertical: 6 },
  eyeText: { color: '#818CF8', fontSize: 12, fontWeight: '600' },
  primaryBtn: {
    backgroundColor: '#5B50F6',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  btnDisabled: { opacity: 0.5 },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  statusText: { color: '#93C5FD', fontSize: 12 },
  modelCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#161A26',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#262B3D',
    padding: 12,
    gap: 8,
  },
  modelCardActive: {
    backgroundColor: 'rgba(91, 80, 246, 0.16)',
    borderColor: '#6366F1',
  },
  modelId: { color: '#F9FAFB', fontSize: 13, fontWeight: '600' },
  modelDesc: { color: '#9CA3AF', fontSize: 11, marginTop: 2 },
  rolePill: {
    backgroundColor: 'rgba(99, 102, 241, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(99, 102, 241, 0.45)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  rolePillText: { color: '#C7D2FE', fontSize: 10, fontWeight: '700' },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#4B5563',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioActive: { backgroundColor: '#5B50F6', borderColor: '#5B50F6' },
  check: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
});
