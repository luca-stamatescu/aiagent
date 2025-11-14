import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { useAudioManager } from '@/hooks/useAudioManager';
import { useVoiceSession } from '@/hooks/useVoiceSession';

interface TranscriptItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

const DEFAULT_HTTP_BASE = (import.meta.env.VITE_BACKEND_URL as string) || 'http://localhost:8000';

export default function VoicePage() {
  const [entries, setEntries] = useState<TranscriptItem[]>([]);
  const [sessionInfo, setSessionInfo] = useState<{
    voiceName?: string;
    language?: string;
    customVoiceAvailable?: boolean;
    customVoiceName?: string;
  } | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [useCustomVoice, setUseCustomVoice] = useState(false);
  const { startRecording, stopRecording, playAudioChunk, stopPlayback } = useAudioManager();
  const { connect, disconnect, sendAudio, onAudio, onTranscript, connectionState, error } = useVoiceSession();
  const displayVoiceName = useMemo(() => {
    if (!sessionInfo) {
      return undefined;
    }
    if (useCustomVoice && sessionInfo.customVoiceName) {
      return sessionInfo.customVoiceName;
    }
    return sessionInfo.voiceName;
  }, [sessionInfo, useCustomVoice]);

  useEffect(() => {
    onAudio((chunk) => {
      playAudioChunk(chunk);
    });
  }, [onAudio, playAudioChunk]);

  useEffect(() => {
    onTranscript((entry) => {
      setEntries((prev) => {
        const existingIndex = prev.findIndex((item) => item.id === entry.id);
        if (existingIndex >= 0) {
          const clone = [...prev];
          clone[existingIndex] = { ...clone[existingIndex], text: entry.text };
          return clone;
        }
        return [
          ...prev,
          {
            id: entry.id,
            role: entry.role,
            text: entry.text,
          },
        ];
      });
    });
  }, [onTranscript]);

  useEffect(() => {
    return () => {
      stopPlayback();
      stopRecording();
      disconnect();
    };
  }, [disconnect, stopPlayback, stopRecording]);

  useEffect(() => {
    const controller = new AbortController();

    const fetchConfig = async () => {
      try {
        const response = await fetch(`${DEFAULT_HTTP_BASE.replace(/\/$/, '')}/config`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          return;
        }
        const data = await response.json();
        setSessionInfo({
          voiceName: data?.voice?.voiceName,
          language: data?.voice?.language,
          customVoiceAvailable: Boolean(data?.customVoice?.available),
          customVoiceName: data?.customVoice?.voiceName ?? undefined,
        });
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          console.warn('Unable to load voice config', err);
        }
      }
    };

    fetchConfig();

    return () => controller.abort();
  }, []);

  const startConversation = useCallback(async () => {
    setIsBusy(true);
    try {
      await connect({ customVoice: useCustomVoice });
      await startRecording((chunk) => {
        sendAudio(chunk);
      });
    } catch (err) {
      console.error('Unable to start Voice Live session', err);
    } finally {
      setIsBusy(false);
    }
  }, [connect, sendAudio, startRecording, useCustomVoice]);

  const stopConversation = useCallback(async () => {
    setIsBusy(true);
    try {
      await stopRecording();
      stopPlayback();
      disconnect();
      setEntries([]);
    } catch (err) {
      console.error('Unable to stop Voice Live session cleanly', err);
    } finally {
      setIsBusy(false);
    }
  }, [disconnect, stopPlayback, stopRecording]);

  const clearTranscript = useCallback(() => {
    setEntries([]);
  }, []);

  const statusLabel = useMemo(() => {
    switch (connectionState) {
      case 'connected':
        return 'Connected';
      case 'connecting':
        return 'Connecting';
      case 'error':
        return 'Error';
      default:
        return 'Idle';
    }
  }, [connectionState]);

  const statusVariant = useMemo(() => {
    switch (connectionState) {
      case 'connected':
        return 'default';
      case 'error':
        return 'destructive';
      case 'connecting':
        return 'secondary';
      default:
        return 'outline';
    }
  }, [connectionState]);

  const isRunning = connectionState === 'connected';

  return (
    <div className="flex flex-col gap-6 p-6">
      <Card>
        <CardHeader>
          <CardTitle>Voice Conversation</CardTitle>
          <CardDescription>
            Stream your microphone audio to the Azure AI Agent using Voice Live and listen to the real-time response.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <Badge variant={statusVariant}>{statusLabel}</Badge>
            {displayVoiceName && (
              <span className="text-sm text-muted-foreground">
                Voice: {displayVoiceName}
                {sessionInfo?.language ? ` (${sessionInfo.language})` : ''}
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-3">
            {isRunning ? (
              <Button variant="destructive" onClick={stopConversation} disabled={isBusy}>
                Stop Conversation
              </Button>
            ) : (
              <Button onClick={startConversation} disabled={isBusy}>
                Start Conversation
              </Button>
            )}
            <Button variant="outline" onClick={clearTranscript} disabled={entries.length === 0}>
              Clear Transcript
            </Button>
          </div>

          {sessionInfo?.customVoiceAvailable && (
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <Checkbox
                checked={useCustomVoice}
                onCheckedChange={(checked) => setUseCustomVoice(checked === true)}
                disabled={isRunning}
              />
              Use custom voice
              {sessionInfo.customVoiceName ? ` (${sessionInfo.customVoiceName})` : ''}
            </label>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Transcript</CardTitle>
          <CardDescription>Live captions for the running conversation.</CardDescription>
        </CardHeader>
        <CardContent>
          {entries.length === 0 ? (
            <p className="text-sm text-muted-foreground">Press “Start Conversation” and speak to your mic to see entries here.</p>
          ) : (
            <div className="flex flex-col gap-4">
              {entries.map((entry) => (
                <div key={entry.id} className="rounded-lg border p-3">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">{entry.role === 'user' ? 'You' : 'Agent'}</p>
                  <p className="text-sm leading-relaxed">{entry.text}</p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
