export interface PBBaseRecord {
  id: string;
  collectionId: string;
  collectionName: string;
  created: string;
  updated: string;
}

export type UserRole = 'admin' | 'player';

export type GamepadLayout = 'nintendo' | 'xbox' | 'sony';

export type KeyboardLayout = 'auto' | 'qwerty' | 'azerty';

export type VideoQuality = 'low' | 'balanced' | 'high' | 'max';

export interface HudPrefs {
  hideHandle: boolean;
  showStats: boolean;
  keepAlive: boolean;
  audioEnabled: boolean;
  audioOutputDeviceId: string;
  microphoneEnabled: boolean;
  microphoneDeviceId: string;
  gamepadEnabled: boolean;
  gamepadLayouts: Record<string, GamepadLayout>;
  keyboardLayout: KeyboardLayout;
  videoQuality: VideoQuality;
  framerate: number;
  manualResolution: { width: number; height: number } | null;
  clipboardIn: boolean;
  clipboardOut: boolean;
  binaryClipboard: boolean;
  scalingDpi: number;
}

export const DEFAULT_HUD_PREFS: HudPrefs = {
  hideHandle: false,
  showStats: false,
  keepAlive: false,
  audioEnabled: true,
  audioOutputDeviceId: 'default',
  microphoneEnabled: false,
  microphoneDeviceId: 'default',
  gamepadEnabled: true,
  gamepadLayouts: {},
  keyboardLayout: 'auto',
  videoQuality: 'high',
  framerate: 60,
  manualResolution: null,
  clipboardIn: true,
  clipboardOut: true,
  binaryClipboard: false,
  scalingDpi: 96,
};

export const UI_STYLES = ['classic', 'soft', 'arcade'] as const;
export type UIStyle = (typeof UI_STYLES)[number];
export const DEFAULT_UI_STYLE: UIStyle = 'arcade';

export type Region = 'eu' | 'us' | 'jp' | 'wor';

export const DEFAULT_REGION: Region = 'eu';

export interface UserRecord extends PBBaseRecord {
  email: string;
  emailVisibility: boolean;
  verified: boolean;
  name: string;
  avatar: string;
  theme: string;
  uiStyle: UIStyle | '';
  role: UserRole;
  region: Region | '';
  hudPrefs: Partial<HudPrefs> | null;
}

export type ImageStatus = 'pending' | 'not_pulled' | 'pulling' | 'up_to_date' | 'outdated' | 'error';

export interface GroupedMount {
  name: string;
  mode: 'ro' | 'rw';
  hostPath?: string;
  containerPath?: string;
}

interface VolumeBase {
  id: string;
  scope: 'shared' | 'perUser';
  hostPath: string;
  containerPath: string;
}

export interface SimpleVolume extends VolumeBase {
  mode: 'ro' | 'rw';
  mounts?: undefined;
}

export interface GroupedVolume extends VolumeBase {
  mounts: GroupedMount[];
  mode?: undefined;
}

export type Volume = SimpleVolume | GroupedVolume;

export function isGroupedVolume(v: Volume): v is GroupedVolume {
  return Array.isArray(v.mounts) && v.mounts.length > 0;
}

export interface ContainerSpec {
  image: string;
  env?: Record<string, string>;
}

export interface FeatureShortcuts {
  provider: string;
  containerPath: string;
}

export interface AppFileSpec {
  id: string;
  volume: string;
  path: string;
  singleFile?: boolean;
  required: boolean;
  maxBytes: number;
}

interface AppTranslation {
  description?: string;
  volumes?: Record<string, string>;
}

export interface AppSpec {
  schemaVersion: 1;
  slug: string;
  version: string;
  name: string;
  icon: string;
  defaultLocale?: string;
  category?: string;
  container: ContainerSpec;
  volumes?: Volume[];
  files?: AppFileSpec[];
  features?: Record<string, unknown>;
  translations?: Record<string, AppTranslation>;
}

// Differences from the catalog's spec. A `null` feature is turned off.
export interface AppOverrides extends Partial<Pick<AppSpec, 'volumes' | 'features'>> {
  container?: Partial<ContainerSpec>;
}

export interface AppState {
  imageDigest?: string;
  imageStatus?: ImageStatus;
}

export interface AppRecord extends PBBaseRecord {
  slug: string;
  catalogSource: string;
  version: string;
  catalogSpec: AppSpec | null;
  spec: AppOverrides | AppSpec;
  state: AppState | null;
  dismissedVersion: string;
}

export interface ShortcutIconURL {
  region: string;
  url: string;
  backdropUrl?: string;
}

export interface LibraryShortcutRecord extends PBBaseRecord {
  user: string;
  app: string;
  externalId: string;
  name: string;
  iconUrls: ShortcutIconURL[];
  launchParams: Record<string, string>;
  metadata: Record<string, string>;
}

export interface ShortcutPreferenceRecord extends PBBaseRecord {
  user: string;
  shortcut: string;
  hidden: boolean;
  lastLaunchedAt: string;
  legacyId?: string;
}

export interface AppShortcutRecord extends LibraryShortcutRecord {
  hidden: boolean;
  lastLaunchedAt?: string | null;
}

export interface CatalogSourceRecord extends PBBaseRecord {
  url: string;
  name: string;
  enabled: boolean;
}

export type SessionStatus = 'starting' | 'ready' | 'stopping' | 'stopped' | 'failed';

export interface SessionRecord extends PBBaseRecord {
  user: string;
  app: string;
  containerName: string;
  containerIp: string;
  port: number;
  status: SessionStatus;
  failureCode: string;
  failureReason: string;
}

export type ParticipantRole = 'player' | 'viewer';

export interface SessionParticipantRecord extends PBBaseRecord {
  token: string;
  session: string;
  user: string;
  displayName: string;
  role: ParticipantRole;
  slot: number | null;
  createdBy: string;
  lastSeenAt: string;
  revokedAt: string;
  expiresAt: string;
}
