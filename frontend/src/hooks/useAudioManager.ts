import { useCallback, useRef } from 'react';
import {
  AUDIO_SAMPLE_RATE,
  decodeAudioChunk,
  encodeAudioChunk,
} from '@/lib/voice/audioCodec';
import audioProcessorWorklet from '@/lib/voice/audioProcessor.worklet.js?raw';

type AudioCallback = (data: Uint8Array) => void;

export function useAudioManager() {
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const micAnalyserNodeRef = useRef<AnalyserNode | null>(null);
  const playbackAnalyserRef = useRef<AnalyserNode | null>(null);
  const audioWorkletRef = useRef<AudioWorkletNode | null>(null);
  const playbackQueueRef = useRef<AudioBufferSourceNode[]>([]);
  const lastPlayTimeRef = useRef<number>(0);
  const isRecordingRef = useRef<boolean>(false);

  const requestMicStream = useCallback(async () => {
    return navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: false,
        autoGainControl: true,
        sampleRate: AUDIO_SAMPLE_RATE,
      },
    });
  }, []);

  const loadAudioWorklet = useCallback(async (audioContext: AudioContext) => {
    const blob = new Blob([audioProcessorWorklet], { type: 'text/javascript' });
    const url = URL.createObjectURL(blob);
    try {
      await audioContext.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
  }, []);

  const startRecording = useCallback(
    async (onAudio: AudioCallback) => {
      if (isRecordingRef.current) {
        return;
      }

      const stream = await requestMicStream();
      mediaStreamRef.current = stream;

      const audioContext = new AudioContext({ sampleRate: AUDIO_SAMPLE_RATE });
      audioContextRef.current = audioContext;
      await loadAudioWorklet(audioContext);

      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 512;
      micAnalyserNodeRef.current = analyser;

      const microphone = audioContext.createMediaStreamSource(stream);
      microphone.connect(analyser);

      const worklet = new AudioWorkletNode(audioContext, 'audio-processor');
      audioWorkletRef.current = worklet;

      worklet.port.onmessage = (event) => {
        if (event.data?.eventType === 'audio') {
          const encoded = encodeAudioChunk(event.data.audioData);
          onAudio(encoded);
        }
      };

      analyser.connect(worklet);
      worklet.connect(audioContext.destination);
      worklet.port.postMessage({ command: 'START_RECORDING' });

      isRecordingRef.current = true;
    },
    [loadAudioWorklet, requestMicStream],
  );

  const stopRecording = useCallback(async () => {
    if (!isRecordingRef.current) {
      return;
    }

    if (audioWorkletRef.current) {
      audioWorkletRef.current.port.postMessage({ command: 'STOP_RECORDING' });
      audioWorkletRef.current.disconnect();
      audioWorkletRef.current = null;
    }

    if (micAnalyserNodeRef.current) {
      micAnalyserNodeRef.current.disconnect();
      micAnalyserNodeRef.current = null;
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }

    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      await audioContextRef.current.close();
      audioContextRef.current = null;
      playbackAnalyserRef.current = null;
    }

    isRecordingRef.current = false;
  }, []);

  const playAudioChunk = useCallback((chunk: Uint8Array) => {
    if (!audioContextRef.current) {
      audioContextRef.current = new AudioContext({ sampleRate: AUDIO_SAMPLE_RATE });
    }

    const audioContext = audioContextRef.current;
    if (!playbackAnalyserRef.current) {
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 512;
      playbackAnalyserRef.current = analyser;
      analyser.connect(audioContext.destination);
    }

    const buffer = decodeAudioChunk(chunk, audioContext);
    const source = audioContext.createBufferSource();
    source.buffer = buffer;
    source.connect(playbackAnalyserRef.current);

    const now = audioContext.currentTime;
    if (lastPlayTimeRef.current < now) {
      lastPlayTimeRef.current = now;
    }

    source.start(lastPlayTimeRef.current);
    playbackQueueRef.current.push(source);
    lastPlayTimeRef.current += buffer.duration;

    source.onended = () => {
      playbackQueueRef.current = playbackQueueRef.current.filter((node) => node !== source);
    };
  }, []);

  const stopPlayback = useCallback(() => {
    playbackQueueRef.current.forEach((node) => {
      try {
        node.stop();
      } catch (error) {
        console.warn('Failed to stop audio source', error);
      }
    });
    playbackQueueRef.current = [];
    if (playbackAnalyserRef.current) {
      playbackAnalyserRef.current.disconnect();
      playbackAnalyserRef.current = null;
    }
  }, []);

  const getMicAnalyser = useCallback(() => micAnalyserNodeRef.current, []);
  const getPlaybackAnalyser = useCallback(() => playbackAnalyserRef.current, []);

  return {
    startRecording,
    stopRecording,
    playAudioChunk,
    stopPlayback,
    isRecording: () => isRecordingRef.current,
    getMicAnalyser,
    getPlaybackAnalyser,
  };
}
