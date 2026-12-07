import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { NvidiaConfigState } from '../types';

interface Props {
  serverUrl: string;
  onChangeServerUrl: (url: string) => void;
  nvidiaConfig: NvidiaConfigState;
  onSaveNvidiaKey: (apiKey: string) => Promise<void>;
  onSelectModels: (plannerModel: string, visionModel: string) => Promise<void>;
}

export const SettingsScreen: React.FC<Props> = ({
  serverUrl,
  onChangeServerUrl,
  nvidiaConfig,
  onSaveNvidiaKey,
  onSelectModels,
}) => {
  const [urlDraft, setUrlDraft] = useState(serverUrl);
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const handleDiscover = async () => {
    if (!apiKeyDraft.trim()) return;
    setLoading(true);
    setStatusMsg('');
    try {
      await onSaveNvidiaKey(apiKeyDraft.trim());
      setApiKeyDraft('');
      setStatusMsg('Connected! Active NVIDIA models discovered.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to connect.');
    } finally {
      setLoading(false);
    }
  };

  const plannerModels = nvidiaConfig.discoveredModels.filter((m) => m.role === 'planner');
  const visionModels = nvidiaConfig.discoveredModels.filter((m) => m.role === 'vision');

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Settings</Text>

      {/* Backend Server URL */}
      <View style={styles.section}>
        <Text style={styles.label}>Cloud Browser Server URL</Text>
        <TextInput
          style={styles.input}
          value={urlDraft}
          onChangeText={setUrlDraft}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="http://YOUR_SERVER_IP:4000"
          placeholderTextColor="#71717a"
        />
        <TouchableOpacity
          style={styles.btn}
          onPress={() => onChangeServerUrl(urlDraft.trim())}
        >
          <Text style={styles.btnText}>Save Server URL</Text>
        </TouchableOpacity>
      </View>

      {/* NVIDIA NIM API Key */}
      <View style={styles.section}>
        <Text style={styles.label}>
          NVIDIA NIM API Key {nvidiaConfig.hasApiKey ? '(Configured ✓)' : '(Not set)'}
        </Text>
        <TextInput
          style={styles.input}
          value={apiKeyDraft}
          onChangeText={setApiKeyDraft}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="nvapi-..."
          placeholderTextColor="#71717a"
        />
        <TouchableOpacity
          style={[styles.btn, loading && styles.btnDisabled]}
          onPress={handleDiscover}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.btnText}>Save Key &amp; Discover Active Models</Text>
          )}
        </TouchableOpacity>
        {statusMsg ? <Text style={styles.status}>{statusMsg}</Text> : null}
      </View>

      {/* Active Models */}
      {nvidiaConfig.discoveredModels.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.label}>
            Active Planner Model ({plannerModels.length} found)
          </Text>
          {plannerModels.slice(0, 6).map((m) => (
            <TouchableOpacity
              key={m.id}
              style={[
                styles.modelItem,
                nvidiaConfig.plannerModel === m.id && styles.modelItemActive,
              ]}
              onPress={() => onSelectModels(m.id, nvidiaConfig.visionModel)}
            >
              <Text style={styles.modelText}>{m.id}</Text>
            </TouchableOpacity>
          ))}

          <Text style={[styles.label, { marginTop: 14 }]}>
            Active Vision Model ({visionModels.length} found)
          </Text>
          {visionModels.slice(0, 6).map((m) => (
            <TouchableOpacity
              key={m.id}
              style={[
                styles.modelItem,
                nvidiaConfig.visionModel === m.id && styles.modelItemActive,
              ]}
              onPress={() => onSelectModels(nvidiaConfig.plannerModel, m.id)}
            >
              <Text style={styles.modelText}>{m.id}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#09090b' },
  content: { padding: 16, gap: 18 },
  title: { color: '#fafafa', fontSize: 20, fontWeight: '700' },
  section: {
    backgroundColor: '#121216',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#27272a',
    gap: 10,
  },
  label: { color: '#e4e4e7', fontSize: 13, fontWeight: '600' },
  input: {
    backgroundColor: '#1e1e24',
    color: '#fafafa',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  btn: {
    backgroundColor: '#2563eb',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  btnDisabled: { opacity: 0.5 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  status: { color: '#93c5fd', fontSize: 12 },
  modelItem: {
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#1e1e24',
  },
  modelItemActive: {
    backgroundColor: '#1d4ed8',
  },
  modelText: { color: '#fafafa', fontSize: 12 },
});
