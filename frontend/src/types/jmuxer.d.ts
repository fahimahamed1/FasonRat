declare module 'jmuxer' {
  interface JMuxerOptions {
    node: string | HTMLElement;
    mode?: 'both' | 'audio' | 'video';
    videoCodec?: 'H264' | 'H265';
    flushingTime?: number;
    maxDelay?: number;
    clearBuffer?: boolean;
    fps?: number;
    readFpsFromTrack?: boolean;
    debug?: boolean;
    onReady?: () => void;
    onData?: () => void;
    onError?: (error: unknown) => void;
    onUnsupportedCodec?: () => void;
    onMissingVideoFrames?: () => void;
    onMissingAudioFrames?: () => void;
    onKeyframePosition?: (time: number) => void;
    onLoggerLog?: (...args: unknown[]) => void;
    onLoggerErr?: (...args: unknown[]) => void;
  }

  interface FeedData {
    video?: Uint8Array;
    audio?: Uint8Array;
    isKeyFrame?: boolean;
    duration?: number;
  }

  export default class JMuxer {
    static isSupported(codec: string): boolean;
    constructor(options: JMuxerOptions);
    feed(data: FeedData): void;
    destroy(): void;
    reset(): void;
  }
}
