export const AUDIO_SAMPLE_RATE = 24000;

export function encodeAudioChunk(float32: Float32Array): Uint8Array {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  return new Uint8Array(int16.buffer);
}

export function decodeAudioChunk(uint8: Uint8Array, audioContext: AudioContext): AudioBuffer {
  const int16 = new Int16Array(uint8.buffer);
  const float32 = new Float32Array(int16.length);

  for (let i = 0; i < int16.length; i += 1) {
    float32[i] = int16[i] / 32768.0;
  }

  const buffer = audioContext.createBuffer(1, float32.length, AUDIO_SAMPLE_RATE);
  buffer.getChannelData(0).set(float32);
  return buffer;
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}
