import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useAudioManager } from '@/hooks/useAudioManager';
import { useVoiceSession } from '@/hooks/useVoiceSession';

interface TranscriptItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

const DEFAULT_HTTP_BASE = (import.meta.env.VITE_BACKEND_URL as string) || 'http://localhost:8000';
const USER_AVATAR_SRC = '/avatars/user-profile.png';
const ASSISTANT_AVATAR_SRC = '/avatars/assistant-profile.png';
const CUSTOM_VOICE_AVATAR_SRC =
  ((import.meta.env.VITE_CUSTOM_VOICE_AVATAR_SRC as string) || '/avatars/custom-voice.png');

export default function VoicePage() {
  const [entries, setEntries] = useState<TranscriptItem[]>([]);
  const [sessionInfo, setSessionInfo] = useState<{
    voiceName?: string;
    language?: string;
    customVoiceAvailable?: boolean;
    customVoiceName?: string;
    customVoiceDisplayName?: string;
  } | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [useCustomVoice, setUseCustomVoice] = useState(false);
  const { startRecording, stopRecording, playAudioChunk, stopPlayback, getMicAnalyser, getPlaybackAnalyser } = useAudioManager();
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
          customVoiceDisplayName: data?.customVoice?.displayName ?? undefined,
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
  const micLevels = useAnalyserLevels(getMicAnalyser, 24);
  const assistantLevels = useAnalyserLevels(getPlaybackAnalyser, 24);
  const micIsActive = useSpeakingDetector(micLevels, 0.18, 250);
  const assistantIsActive = useSpeakingDetector(assistantLevels, 0.14, 250);
  const customVoiceAvailable = sessionInfo?.customVoiceAvailable;
  const friendlyCustomVoiceName = sessionInfo?.customVoiceDisplayName || sessionInfo?.customVoiceName;
  const assistantLabel = useMemo(() => {
    if (useCustomVoice && customVoiceAvailable && friendlyCustomVoiceName) {
      return friendlyCustomVoiceName;
    }
    return 'AI Agent';
  }, [customVoiceAvailable, friendlyCustomVoiceName, useCustomVoice]);
  const assistantAvatarSrc = useMemo(() => {
    if (useCustomVoice && customVoiceAvailable) {
      return CUSTOM_VOICE_AVATAR_SRC;
    }
    return ASSISTANT_AVATAR_SRC;
  }, [customVoiceAvailable, useCustomVoice]);
  const assistantSubtitle = useMemo(
    () => (useCustomVoice ? 'Custom voice playback' : 'Streaming assistant audio'),
    [useCustomVoice],
  );

  return (
    <div className="flex h-full flex-col gap-5 p-6">
      <Card className="border-primary/30 bg-gradient-to-b from-background to-primary/5 shadow-xl">
        <CardHeader>
          <CardTitle>Voice Conversation</CardTitle>
        </CardHeader>
        <CardContent className="pb-6">
          <div className="grid gap-6 md:grid-cols-2">
            <ParticipantPanel
              label="You"
              subtitle="Live microphone input"
              avatarSrc={USER_AVATAR_SRC}
              fallbackLabel="U"
              isActive={micIsActive}
              sessionActive={isRunning}
              levels={micLevels}
              accentClass="bg-blue-500"
            />
            <ParticipantPanel
              label={assistantLabel}
              subtitle={assistantSubtitle}
              avatarSrc={assistantAvatarSrc}
              fallbackLabel="AI"
              isActive={assistantIsActive}
              sessionActive={isRunning}
              levels={assistantLevels}
              accentClass="bg-emerald-500"
            />
          </div>
        </CardContent>
      </Card>

      <Card className="border-muted-foreground/20 bg-background/70">
        <CardHeader>
          <CardTitle>Agent Knowledge</CardTitle>
          <CardDescription>What this agent can reach in real time.</CardDescription>
        </CardHeader>
        <CardContent className="pb-4">
          <div className="grid gap-3 md:grid-cols-2">
            <KnowledgeSourceCard
              name="Bing"
              description="Access to the internet's knowledge"
              imageSrc="/bing.png"
              status="enabled"
            />
            <KnowledgeSourceCard
              name="AI Search"
              description="Access to internal, company data"
              imageSrc="/aisearch.png"
              status="disabled"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <CardTitle>Session Controls</CardTitle>
            <CardDescription>Manage the live call, toggle custom voices, and keep the canvas clean.</CardDescription>
          </div>
          <br />
          <div className="flex flex-col items-start gap-1 text-left md:items-end md:text-right">
            <Badge variant={statusVariant} className="w-fit">
              {statusLabel}
            </Badge>
            {displayVoiceName && (
              <span className="text-sm text-muted-foreground">
                Voice: {displayVoiceName}
                {sessionInfo?.language ? ` (${sessionInfo.language})` : ''}
              </span>
            )}
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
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
              {friendlyCustomVoiceName ? ` (${friendlyCustomVoiceName})` : ''}
            </label>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}
        </CardContent>
      </Card>

      <Card className="flex h-full flex-col">
        <CardHeader>
          <CardTitle>Transcript</CardTitle>
          <CardDescription>Scrollable log of everything both sides have said.</CardDescription>
        </CardHeader>
        <CardContent className="flex-1">
          {entries.length === 0 ? (
            <p className="text-sm text-muted-foreground">Press “Start Conversation” and speak to your mic to see entries here.</p>
          ) : (
            <div className="flex max-h-80 flex-col gap-4 overflow-y-auto pr-1">
              {entries.map((entry) => (
                <div key={entry.id} className={`flex ${entry.role === 'user' ? 'justify-start' : 'justify-end'}`}>
                  <div
                    className={`max-w-xl rounded-2xl border bg-background/80 p-3 shadow-sm ${
                      entry.role === 'user' ? 'border-blue-200 text-blue-950' : 'border-emerald-200 text-emerald-950'
                    }`}
                  >
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {entry.role === 'user' ? 'You' : 'Agent'}
                    </p>
                    <p className="text-sm leading-relaxed">{entry.text}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

interface ParticipantPanelProps {
  label: string;
  subtitle: string;
  avatarSrc: string;
  fallbackLabel: string;
  isActive: boolean;
  sessionActive: boolean;
  levels: number[];
  accentClass: string;
}

interface KnowledgeSourceCardProps {
  name: string;
  description: string;
  imageSrc: string;
  status: 'enabled' | 'disabled';
}

function KnowledgeSourceCard({ name, description, imageSrc, status }: KnowledgeSourceCardProps) {
  const isEnabled = status === 'enabled';
  const StatusIcon = isEnabled ? CheckCircle2 : XCircle;
  const statusClasses = isEnabled ? 'text-emerald-600 border-emerald-100 bg-emerald-50' : 'text-red-500 border-red-100 bg-red-50';
  const statusLabel = isEnabled ? 'Set up' : 'Not set up';

  return (
    <div className="rounded-2xl border bg-background/80 p-4 text-center shadow">
      <div className="flex flex-col items-center gap-4">
        <img src={imageSrc} alt={`${name} badge`} className="h-12 w-12 object-contain" />
        <div>
          <p className="text-base font-semibold">{name}</p>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        <div className={`flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${statusClasses}`}>
          <StatusIcon className="h-4 w-4" />
          <span>{statusLabel}</span>
        </div>
      </div>
    </div>
  );
}

function ParticipantPanel({ label, subtitle, avatarSrc, fallbackLabel, isActive, sessionActive, levels, accentClass }: ParticipantPanelProps) {
  const statusLabel = !sessionActive ? 'Idle' : isActive ? 'Speaking' : 'Listening';
  const statusVariant = !sessionActive ? 'outline' : isActive ? 'default' : 'outline';

  return (
    <div className="flex flex-col items-center gap-4 rounded-2xl border bg-background/70 p-6 text-center shadow-sm">
      <Avatar className={`h-20 w-20 border-4 ${isActive ? 'border-primary shadow-lg' : 'border-muted shadow'}`}>
        <AvatarImage src={avatarSrc} alt={`${label} avatar`} />
        <AvatarFallback className="text-lg font-semibold uppercase">{fallbackLabel}</AvatarFallback>
      </Avatar>
      <div>
        <p className="text-lg font-semibold">{label}</p>
        <p className="text-sm text-muted-foreground">{subtitle}</p>
      </div>
      <WaveformVisualizer levels={levels} accentClass={accentClass} />
      <Badge variant={statusVariant}>{statusLabel}</Badge>
    </div>
  );
}

interface WaveformVisualizerProps {
  levels: number[];
  accentClass: string;
}

function WaveformVisualizer({ levels, accentClass }: WaveformVisualizerProps) {
  const safeLevels = levels.length > 0 ? levels : Array.from({ length: 16 }, () => 0);

  return (
    <div className="flex h-24 w-full items-end justify-center gap-1 rounded-xl bg-muted/40 p-3">
      {safeLevels.map((level, index) => {
        const amplified = Math.min(1, level * 1.8);
        return (
          <span
            key={`wave-${index}`}
            className={`w-1 rounded-full transition-all duration-150 ease-out ${accentClass}`}
            style={{ height: `${Math.max(8, Math.round(amplified * 100))}%`, opacity: Math.min(1, 0.4 + amplified) }}
          />
        );
      })}
    </div>
  );
}

function useAnalyserLevels(getAnalyser: () => AnalyserNode | null, barCount = 24) {
  const [levels, setLevels] = useState<number[]>(() => Array.from({ length: barCount }, () => 0));

  useEffect(() => {
    let rafId: number;
    let dataArray: Uint8Array | null = null;

    const sample = () => {
      const analyser = getAnalyser();
      if (analyser) {
        const bufferLength = analyser.fftSize;
        if (!dataArray || dataArray.length !== bufferLength) {
          dataArray = new Uint8Array(bufferLength);
        }
        analyser.getByteTimeDomainData(dataArray);
        const sliceSize = Math.max(1, Math.floor(bufferLength / barCount));
        const nextLevels = Array.from({ length: barCount }, (_, sliceIndex) => {
          let sum = 0;
          let count = 0;
          for (let i = 0; i < sliceSize; i++) {
            const dataIndex = sliceIndex * sliceSize + i;
            if (!dataArray || dataIndex >= bufferLength) {
              break;
            }
            sum += Math.abs(dataArray[dataIndex] - 128);
            count += 1;
          }
          if (count === 0) {
            return 0;
          }
          return Math.min(1, (sum / count) / 48);
        });
        setLevels(nextLevels);
      } else {
        setLevels((prev) => prev.map((level) => level * 0.9));
      }
      rafId = requestAnimationFrame(sample);
    };

    rafId = requestAnimationFrame(sample);
    return () => cancelAnimationFrame(rafId);
  }, [barCount, getAnalyser]);

  useEffect(() => {
    setLevels(Array.from({ length: barCount }, () => 0));
  }, [barCount]);

  return levels;
}

function useSpeakingDetector(levels: number[], threshold = 0.2, holdMs = 250) {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const releaseTimer = useRef<number | null>(null);

  useEffect(() => {
    const maxLevel = levels.length ? Math.max(...levels) : 0;
    if (maxLevel >= threshold) {
      if (releaseTimer.current) {
        clearTimeout(releaseTimer.current);
        releaseTimer.current = null;
      }
      if (!isSpeaking) {
        setIsSpeaking(true);
      }
      return;
    }

    if (isSpeaking && !releaseTimer.current) {
      releaseTimer.current = window.setTimeout(() => {
        setIsSpeaking(false);
        releaseTimer.current = null;
      }, holdMs);
    }
  }, [holdMs, isSpeaking, levels, threshold]);

  useEffect(() => {
    return () => {
      if (releaseTimer.current) {
        clearTimeout(releaseTimer.current);
      }
    };
  }, []);

  return isSpeaking;
}
