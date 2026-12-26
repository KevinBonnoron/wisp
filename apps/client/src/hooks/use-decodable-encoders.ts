import { useQuery } from '@tanstack/react-query';

// The codec strings Selkies probes: it falls back to another encoder when the browser refuses one.
const ENCODER_CODECS: Record<string, string> = {
  h264enc: 'avc1.42E01E',
  h265enc: 'hev1.1.6.L93.B0',
  av1enc: 'av01.0.05M.08',
  vp9enc: 'vp09.00.31.08',
  vp8enc: 'vp8',
};

const ENCODER_MIME_TYPES: Record<string, string> = {
  h264enc: 'video/h264',
  h265enc: 'video/h265',
  av1enc: 'video/av1',
  vp9enc: 'video/vp9',
  vp8enc: 'video/vp8',
};

async function canDecode(codec: string): Promise<boolean> {
  if (typeof VideoDecoder === 'undefined') {
    return false;
  }

  for (const hardwareAcceleration of ['no-preference', 'prefer-software'] as const) {
    const { supported } = await VideoDecoder.isConfigSupported({ codec, codedWidth: 1280, codedHeight: 720, hardwareAcceleration }).catch(() => ({ supported: false }));
    if (supported) {
      return true;
    }
  }

  return false;
}

// WebRTC has its own decoders: a browser may play a format here and refuse it there.
async function probeEncoders(webrtc: boolean): Promise<Record<string, boolean>> {
  if (webrtc) {
    const received = new Set(RTCRtpReceiver.getCapabilities('video')?.codecs.map(({ mimeType }) => mimeType.toLowerCase()));
    return Object.fromEntries(Object.entries(ENCODER_MIME_TYPES).map(([encoder, mimeType]) => [encoder, received.has(mimeType)]));
  }

  return Object.fromEntries(await Promise.all(Object.entries(ENCODER_CODECS).map(async ([encoder, codec]) => [encoder, await canDecode(codec)] as const)));
}

export function useDecodableEncoders(webrtc: boolean) {
  const { data } = useQuery({ queryKey: ['decodable-encoders', webrtc], queryFn: () => probeEncoders(webrtc), staleTime: Number.POSITIVE_INFINITY });
  return (encoder: string) => data?.[encoder] ?? true;
}
