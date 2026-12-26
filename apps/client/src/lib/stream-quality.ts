import type { VideoQuality } from '@/lib/types';

export const VIDEO_QUALITIES: ReadonlyArray<VideoQuality> = ['low', 'balanced', 'high', 'max'];

// Mbps at 1080p60. On moving game scenes, NVENC H.264 measured 30 dB at 8, 37 at 25, 42 at 50.
const REFERENCE_MBPS: Record<VideoQuality, number> = { low: 10, balanced: 25, high: 50, max: 100 };
const REFERENCE_PIXELS_PER_SECOND = 1920 * 1080 * 60;

export const JPEG_QUALITY: Record<VideoQuality, number> = { low: 50, balanced: 70, high: 85, max: 95 };

export interface StreamSize {
  width: number;
  height: number;
}

// Neighbouring pixels and frames look alike, so the rate grows slower than their number.
export function videoMbps(quality: VideoQuality, size: StreamSize, framerate: number): number {
  const ratio = (size.width * size.height * framerate) / REFERENCE_PIXELS_PER_SECOND;
  return Math.max(2, Math.round(REFERENCE_MBPS[quality] * ratio ** 0.75));
}
