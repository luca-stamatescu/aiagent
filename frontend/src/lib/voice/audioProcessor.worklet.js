class AudioProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.isRecording = false;
    this.bufferSize = 2400;
    this.currentBuffer = [];

    this.port.onmessage = (event) => {
      if (event.data?.command === 'START_RECORDING') {
        this.isRecording = true;
        this.currentBuffer = [];
      }

      if (event.data?.command === 'STOP_RECORDING') {
        this.isRecording = false;
        if (this.currentBuffer.length > 0) {
          this.flushBuffer();
        }
      }
    };
  }

  flushBuffer() {
    if (this.currentBuffer.length === 0) {
      return;
    }

    const audioData = new Float32Array(this.currentBuffer);
    this.port.postMessage({
      eventType: 'audio',
      audioData,
    });
    this.currentBuffer = [];
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || !this.isRecording) {
      return true;
    }

    const chunk = input[0];
    this.currentBuffer.push(...chunk);

    if (this.currentBuffer.length >= this.bufferSize) {
      this.flushBuffer();
    }

    return true;
  }
}

registerProcessor('audio-processor', AudioProcessor);
