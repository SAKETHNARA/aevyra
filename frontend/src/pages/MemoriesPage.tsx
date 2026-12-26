import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Link, useSearchParams} from 'react-router-dom';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Compass,
  Expand,
  Film,
  HardDrive,
  Image as ImageIcon,
  Info,
  Lock,
  Download,
  MapPin,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import {DestinationMedia} from '../components/ui/DestinationMedia';
import {beginDriveConnection, deleteDriveFile, disconnectDrive, downloadDriveFile, getDriveConnectionState, listDriveMedia, uploadDriveFile, type DriveConnectionState} from '../services/drive/driveService';
import {SAMPLE_MEMORIES} from '../data/sampleAppData';
import {
  CinematicBackground,
  GLASS_INPUT_CLASS,
  GlassBadge,
  GlassButton,
  GlassEmptyState,
  GlassModal,
  GlassPanel,
  GlassStaggerContainer,
  GlassStaggerItem,
  GlassTabs,
} from '../components/glass';
import {useItineraryStops} from '../store/itineraryStore';
import {useJourney} from '../store/journeyStore';
import {useCollaboration} from '../store/collaborationStore';
import {useTheme} from '../store/themeStore';
import {useAuth} from '../store/authStore';
import {getAuthGeneration, isCurrentAccountRequest} from '../store/authRequestIdentity';
import type {MemoryItem} from '../types';

const LOCAL_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const LOCAL_IMAGE_EXTENSIONS = /\.(jpe?g|png|webp)$/i;
const MAX_DRIVE_UPLOAD_BYTES = 100 * 1024 * 1024;
type LocalPreviewState = 'idle' | 'processing' | 'ready' | 'error';
type MemoryStorageMode = 'local' | 'cloud';

function driveCallbackMessageFor(reason: string | null): string {
  switch (reason) {
    case 'drive_root_unverified':
      return 'Google Drive authorization succeeded, but Aevyra could not verify the existing root folder. Existing mappings were preserved and no duplicate folder was created. Verify access to the original Aevyra folder, then retry.';
    case 'drive_root_missing_or_inaccessible':
      return 'The existing Aevyra root folder is missing or inaccessible to this Google account. Existing mappings were preserved and no replacement folder was created.';
    case 'drive_root_ownership_failed':
      return 'The existing Aevyra root folder is not owned by the authorized Google account. Existing mappings were preserved and were not reused.';
    case 'drive_root_ambiguous':
      return 'Multiple Aevyra root folders were found and ownership could not safely identify one. No duplicate folder was created; verify the original folder and retry.';
    case 'drive_account_mismatch':
      return 'This Google account does not match the account associated with the existing Drive connection. Existing mappings were preserved and were not reused.';
    case 'google_invalid_grant':
      return 'Google authorization was revoked or expired. Retry Google Drive connection and complete consent again.';
    case 'drive_object_missing_or_inaccessible':
      return 'A Drive object is missing or inaccessible. Existing mappings were preserved; no object was deleted or replaced.';
    default:
      return 'Google Drive could not complete the connection. Existing mappings were preserved; please try again.';
  }
}

/** Compress an uploaded image to a modest JPEG data URL so browser localStorage stays healthy. */
function compressLocalImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('Empty image data.'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(src);
      img.onload = () => {
        const maxDim = 1200;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        try {
          resolve(canvas.toDataURL('image/jpeg', 0.8));
        } catch {
          resolve(src);
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

async function dataUrlToFile(dataUrl: string, fileName: string): Promise<File> {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return new File([blob], fileName, {type: blob.type || 'image/jpeg'});
}

export function MemoriesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tripParam = searchParams.get('trip') || 'all';

  const {prefs} = useTheme();
  const {session, user} = useAuth();
  const {trips} = useItineraryStops();
  const {memories, addMemory, updateMemory, removeMemory} = useJourney();
  const {canSimulatedActorDeleteMemory, getWorkspace, registerMemoryUploader} = useCollaboration();

  const resolvedTripParam =
    tripParam === 'all' || trips.some((t) => t.id === tripParam) ? tripParam : 'all';
  const [selectedTripId, setSelectedTripId] = useState<string>(resolvedTripParam);
  const [dayFilter, setDayFilter] = useState<string>('all');
  const [mediaFilter, setMediaFilter] = useState<'all' | 'photo' | 'video'>('all');
  const [driveNoticeVisible, setDriveNoticeVisible] = useState(false);
  const [driveCallbackMessage, setDriveCallbackMessage] = useState<string | null>(null);

  // Full-screen Glass Lightbox viewer state
  const [lightboxMemoryId, setLightboxMemoryId] = useState<string | null>(null);
  // Accessible Delete Confirmation state
  const [pendingDeleteMem, setPendingDeleteMem] = useState<MemoryItem | null>(null);
  // Add Local Memory modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newTripId, setNewTripId] = useState<string>(trips[0]?.id ?? '');
  const [newDayNumber, setNewDayNumber] = useState<number>(1);
  const [newLocation, setNewLocation] = useState('');
  const [newCaption, setNewCaption] = useState('');
  const [newMediaType, setNewMediaType] = useState<'photo' | 'video'>('photo');
  const [newImageDataUrl, setNewImageDataUrl] = useState<string | undefined>(undefined);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [selectedFileSize, setSelectedFileSize] = useState<number | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [driveUploadProgress, setDriveUploadProgress] = useState<number | null>(null);
  const [localPreviewState, setLocalPreviewState] = useState<LocalPreviewState>('idle');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSelectedTripId(resolvedTripParam);
    setDayFilter('all');
  }, [resolvedTripParam]);

  const [driveState, setDriveState] = useState<DriveConnectionState>({connected: false, configured: false, folderName: null, googleEmail: null, phaseNote: 'Checking Google Drive connection…'});
  const [driveDisconnectOpen, setDriveDisconnectOpen] = useState(false);
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveConnectBusy, setDriveConnectBusy] = useState(false);
  const [memoryStorageMode, setMemoryStorageMode] = useState<MemoryStorageMode>('local');
  const [cloudMediaUrl, setCloudMediaUrl] = useState<string | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const uploadAccountRef = useRef<string | null>(user?.id ?? null);
  useEffect(() => {
    if (uploadAccountRef.current !== (user?.id ?? null)) uploadAbortRef.current?.abort();
    uploadAccountRef.current = user?.id ?? null;
  }, [user?.id]);
  useEffect(() => { void getDriveConnectionState(session?.access_token).then(setDriveState); }, [session?.access_token]);
  useEffect(() => {
    if (!session?.access_token || !driveState.connected) return;
    void listDriveMedia(session.access_token).then((records) => {
      for (const record of records) updateMemory(record.memoryLocalId, {storageState: 'cloud', cloudDriveFileId: record.driveFileId, cloudFileName: record.fileName, cloudByteSize: record.byteSize});
    }).catch(() => { /* status remains accurate; media can be retried on the next refresh */ });
  }, [driveState.connected, session?.access_token, updateMemory]);
  useEffect(() => {
    const driveResult = searchParams.get('drive');
    if (driveResult === 'connected') {
      setDriveNoticeVisible(true);
      setDriveCallbackMessage('Google Drive is connected. Your private Aevyra folder is ready.');
      window.scrollTo({top: 0, left: 0, behavior: 'auto'});
      void getDriveConnectionState(session?.access_token).then(setDriveState);
    } else if (driveResult !== 'error') return;
    if (driveResult === 'error') {
      setDriveNoticeVisible(true);
      setDriveCallbackMessage(driveCallbackMessageFor(searchParams.get('reason')));
      window.scrollTo({top: 0, left: 0, behavior: 'auto'});
    }
    const next = new URLSearchParams(searchParams);
    next.delete('drive');
    next.delete('reason');
    setSearchParams(next, {replace: true});
  }, [searchParams, session?.access_token, setSearchParams]);
  const personalMemories = useMemo(() => memories.filter((memory) => !memory.isSampleDemo), [memories]);
  const demoMemories = useMemo(() => SAMPLE_MEMORIES.map((memory) => ({...memory, isSampleDemo: true})), []);

  const selectedTrip = useMemo(
    () => (selectedTripId !== 'all' ? trips.find((t) => t.id === selectedTripId) ?? null : null),
    [trips, selectedTripId],
  );

  const dayTabItems = useMemo(() => {
    const maxFromMemories = personalMemories.reduce((m, item) => Math.max(m, item.dayNumber || 0), 0);
    const maxDay = selectedTrip ? selectedTrip.days.length : maxFromMemories;
    const count = Math.min(30, Math.max(0, maxDay));
    return [
      {id: 'all', label: 'All Days'},
      ...Array.from({length: count}, (_, i) => ({
        id: String(i + 1),
        label: `Day ${i + 1}`,
      })),
    ];
  }, [selectedTrip, personalMemories]);

  const filteredMemories = useMemo(() => {
    return personalMemories.filter((item) => {
      if (selectedTripId !== 'all') {
        const matchesId = item.tripId === selectedTripId;
        const matchesTitle =
          selectedTrip &&
          !item.tripId &&
          item.tripTitle.toLowerCase() === selectedTrip.title.toLowerCase();
        if (!matchesId && !matchesTitle) return false;
      }
      if (dayFilter !== 'all' && item.dayNumber !== Number(dayFilter)) return false;
      if (mediaFilter !== 'all' && item.mediaType !== mediaFilter) return false;
      return true;
    });
  }, [personalMemories, selectedTripId, selectedTrip, dayFilter, mediaFilter]);

  const lightboxIndex = useMemo(
    () =>
      lightboxMemoryId
        ? filteredMemories.findIndex((m) => m.id === lightboxMemoryId)
        : -1,
    [filteredMemories, lightboxMemoryId],
  );
  const lightboxMemory = lightboxIndex >= 0 ? filteredMemories[lightboxIndex] : null;
  useEffect(() => {
    if (!lightboxMemory?.cloudDriveFileId || !session?.access_token) { setCloudMediaUrl(null); return; }
    let active = true;
    void downloadDriveFile(session.access_token, lightboxMemory.cloudDriveFileId).then((blob) => {
      if (active) setCloudMediaUrl(URL.createObjectURL(blob));
    }).catch(() => { if (active) setCloudMediaUrl(null); });
    return () => { active = false; setCloudMediaUrl((previous) => { if (previous) URL.revokeObjectURL(previous); return null; }); };
  }, [lightboxMemory?.cloudDriveFileId, session?.access_token]);

  const stepLightbox = useCallback(
    (delta: number) => {
      if (filteredMemories.length <= 1 || lightboxIndex < 0) return;
      const nextIdx = (lightboxIndex + delta + filteredMemories.length) % filteredMemories.length;
      setLightboxMemoryId(filteredMemories[nextIdx].id);
    },
    [filteredMemories, lightboxIndex],
  );

  useEffect(() => {
    if (!lightboxMemory) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') stepLightbox(1);
      else if (e.key === 'ArrowLeft') stepLightbox(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxMemory, stepLightbox]);

  const handleTripFilterChange = (nextId: string) => {
    setSelectedTripId(nextId);
    setDayFilter('all');
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (nextId === 'all') next.delete('trip');
      else next.set('trip', nextId);
      return next;
    });
  };

  const canDeleteItem = (mem: MemoryItem) =>
    !mem.isSampleDemo && (!mem.tripId || canSimulatedActorDeleteMemory(mem.tripId, mem.id));

  const handleConfirmDelete = async () => {
    if (!pendingDeleteMem) return;
    if (pendingDeleteMem.cloudDriveFileId && session?.access_token) {
      try { await deleteDriveFile(session.access_token, pendingDeleteMem.cloudDriveFileId); }
      catch (error) { setDriveNoticeVisible(true); setDriveCallbackMessage(error instanceof Error ? error.message : 'Google Drive deletion failed.'); return; }
    }
    if (lightboxMemoryId === pendingDeleteMem.id) {
      setLightboxMemoryId(null);
    }
    removeMemory(pendingDeleteMem.id);
    setPendingDeleteMem(null);
  };

  const handleOpenAddModal = (mode: MemoryStorageMode = 'local') => {
    setMemoryStorageMode(mode);
    const defaultTrip = selectedTrip ?? trips[0];
    setNewTripId(defaultTrip?.id ?? '');
    setNewDayNumber(dayFilter !== 'all' ? Number(dayFilter) || 1 : 1);
    setNewLocation(defaultTrip?.destinations[0] ?? '');
    setNewCaption('');
    setNewMediaType('photo');
    setNewImageDataUrl(undefined);
    setSelectedFileName(null);
    setSelectedFileSize(null);
    setSelectedFile(null);
    setDriveUploadProgress(null);
    setLocalPreviewState('idle');
    setUploadError(null);
    setAddModalOpen(true);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size < 1 || file.size > MAX_DRIVE_UPLOAD_BYTES) {
      setSelectedFile(null);
      setSelectedFileName(file.name);
      setSelectedFileSize(file.size);
      setLocalPreviewState('error');
      setUploadError('Choose a supported file between 1 byte and 100 MB.');
      return;
    }
    const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(file.name);
    const hasSupportedType = LOCAL_IMAGE_TYPES.has(file.type) || LOCAL_IMAGE_EXTENSIONS.test(file.name) || isVideo;
    if (!hasSupportedType) {
      setNewImageDataUrl(undefined);
      setSelectedFileName(file.name);
      setSelectedFileSize(file.size);
      setLocalPreviewState('error');
      setUploadError('Supported attachments are JPG, PNG, WebP images or MP4, MOV and WebM videos.');
      return;
    }
    try {
      setUploadError(null);
      setSelectedFileName(file.name);
      setSelectedFileSize(file.size);
      setSelectedFile(file);
      setLocalPreviewState('processing');
      if (isVideo) { setNewMediaType('video'); setNewImageDataUrl(undefined); }
      else { setNewMediaType('photo'); setNewImageDataUrl(await compressLocalImage(file)); }
      setLocalPreviewState('ready');
    } catch {
      setLocalPreviewState('error');
      setUploadError('Could not load that image. You can still save using the trip cover photo.');
    }
  };

  const handleSaveMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLocation.trim() || !newCaption.trim()) return;
    if (memoryStorageMode === 'cloud' && (!selectedFile || !session?.access_token || !driveState.connected)) {
      setUploadError('Choose a photo or supported video while Google Drive is connected.');
      return;
    }
    const targetTrip = trips.find((t) => t.id === newTripId) ?? trips[0];
    const created = addMemory({
      tripId: targetTrip?.id,
      tripTitle: targetTrip?.title ?? 'Personal India Journey',
      dayNumber: Math.max(1, newDayNumber),
      location: newLocation.trim(),
      caption: newCaption.trim(),
      mediaType: newMediaType,
      imageUrl: newImageDataUrl ?? targetTrip?.imageUrl,
      illustrationVariant: targetTrip?.illustrationVariant ?? 'rishikesh',
      capturedLabel: `Added locally · ${new Date().toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
      })}`,
      isSampleDemo: false,
      storageState: memoryStorageMode === 'cloud' ? 'uploading' : 'local',
    });
    if (targetTrip?.id) {
      registerMemoryUploader(targetTrip.id, created.id);
    }
    if (memoryStorageMode === 'cloud' && selectedFile && session?.access_token) {
      const requestUserId = user?.id;
      const requestGeneration = getAuthGeneration();
      const requestIsCurrent = () => Boolean(requestUserId && isCurrentAccountRequest(requestUserId, requestGeneration));
      const controller = new AbortController();
      try {
        setDriveUploadProgress(0);
        uploadAbortRef.current = controller;
        const uploaded = await uploadDriveFile({accessToken: session.access_token, file: selectedFile, tripId: targetTrip?.id, tripTitle: targetTrip?.title, memoryId: created.id, signal: controller.signal, onProgress: ({loaded, total}) => setDriveUploadProgress(total ? Math.round((loaded / total) * 100) : null)});
        if (!requestIsCurrent()) return;
        updateMemory(created.id, {storageState: 'cloud', cloudDriveFileId: uploaded.id, cloudFileName: uploaded.name, cloudByteSize: selectedFile.size});
        setUploadError(null);
      } catch (error) {
        if (requestIsCurrent()) {
          updateMemory(created.id, {storageState: 'failed'});
          setUploadError(error instanceof Error ? `${error.message} The local memory was kept; use Back up to Drive to retry.` : 'Drive upload failed. The local memory was kept.');
        }
      } finally {
        if (uploadAbortRef.current === controller) uploadAbortRef.current = null;
        setDriveUploadProgress(null);
      }
    }
    setAddModalOpen(false);
  };

  const handleBackupMemory = async (memory: MemoryItem) => {
    if (!session?.access_token || !driveState.connected || memory.isSampleDemo) return;
    const requestUserId = user?.id;
    const requestGeneration = getAuthGeneration();
    const requestIsCurrent = () => Boolean(requestUserId && isCurrentAccountRequest(requestUserId, requestGeneration));
    if (!memory.imageUrl?.startsWith('data:')) { setDriveNoticeVisible(true); setDriveCallbackMessage('This memory has no original local media available for backup. Add the original photo or video again.'); return; }
    try {
      updateMemory(memory.id, {storageState: 'uploading'});
      const file = await dataUrlToFile(memory.imageUrl, `aevyra-${memory.id}.${memory.mediaType === 'photo' ? 'jpg' : 'mp4'}`);
      const controller = new AbortController();
      uploadAbortRef.current = controller;
      const uploaded = await uploadDriveFile({accessToken: session.access_token, file, tripId: memory.tripId, tripTitle: memory.tripTitle, memoryId: memory.id, signal: controller.signal});
      if (!requestIsCurrent()) return;
      updateMemory(memory.id, {storageState: 'cloud', cloudDriveFileId: uploaded.id, cloudFileName: uploaded.name, cloudByteSize: file.size});
    } catch (error) {
      if (requestIsCurrent()) {
        updateMemory(memory.id, {storageState: 'failed'});
        setDriveNoticeVisible(true);
        setDriveCallbackMessage(error instanceof Error ? error.message : 'Google Drive backup failed.');
      }
    } finally {
      if (uploadAbortRef.current) uploadAbortRef.current = null;
    }
  };

  const handleDisconnectDrive = async () => {
    if (!session?.access_token) return;
    setDriveBusy(true);
    try {
      const result = await disconnectDrive(session.access_token);
      setDriveState({connected: false, configured: driveState.configured, folderName: null, googleEmail: null, phaseNote: 'Google Drive is disconnected.'});
      setDriveCallbackMessage(
        result.revocation === 'confirmed'
          ? 'Google Drive disconnected. Existing files, folders, Drive mappings, memories and trips were preserved.'
          : 'Google Drive disconnected, but OAuth revocation was not confirmed. Manually remove Aevyra from your Google Account third-party connections. Existing files, folders, Drive mappings, memories and trips were preserved.',
      );
      setDriveNoticeVisible(true);
      setDriveDisconnectOpen(false);
    } catch (error) {
      setDriveCallbackMessage(error instanceof Error ? error.message : 'Unable to disconnect Google Drive.');
      setDriveNoticeVisible(true);
    } finally { setDriveBusy(false); }
  };

  return (
    <CinematicBackground variant="memories">
      <div className="min-w-0 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5 lg:pt-6 pb-20 lg:pb-12 space-y-6">
        <header aria-labelledby="memories-page-title" className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[var(--glass-border-subtle)] pb-5">
          <div className="space-y-1.5">
            <p className="text-xs font-medium tracking-[0.14em] uppercase text-[var(--accent-text)]">
              Local Photo &amp; Video Archive · Synced with Active Journey Mode
            </p>
            <h1 id="memories-page-title" className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--text-primary)]">
              Travel Memories ({filteredMemories.length})
            </h1>
            <p className="max-w-2xl text-xs sm:text-sm leading-relaxed text-[var(--text-secondary)]">
              Revisit moments captured across your journeys. {driveState.connected ? 'Google Drive is ready for private backups; direct uploads retain the selected file.' : 'Local memories stay in this browser until Google Drive is connected.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
            <select
              value={selectedTripId}
              onChange={(e) => handleTripFilterChange(e.target.value)}
              aria-label="Filter memories by trip"
              className={`${GLASS_INPUT_CLASS} min-h-[44px] w-full sm:w-auto sm:min-w-[190px] py-2 text-xs [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
            >
              <option value="all">All Trips ({memories.length})</option>
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => handleOpenAddModal('local')}
              className="aevyra-gold-btn min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Add Local Memory</span>
            </button>

            {driveState.connected && (
              <button
                type="button"
                onClick={() => handleOpenAddModal('cloud')}
                className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner border-[var(--glass-gold-border)] hover:bg-[var(--glass-hover)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
              >
                <Upload className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Upload Memory</span>
              </button>
            )}

            {selectedTrip && (
              <>
                <Link
                  to={`/trips/${encodeURIComponent(selectedTrip.id)}/collaborate?tab=privacy`}
                  className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] border-[var(--glass-gold-border)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                >
                  <Lock className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Media Permissions</span>
                </Link>
                <Link
                  to={`/journey/${encodeURIComponent(selectedTrip.id)}`}
                  className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] hover:border-[var(--glass-border-strong)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                >
                  <Compass className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>Open Journey</span>
                </Link>
              </>
            )}

            <GlassButton
              type="button"
              disabled={driveConnectBusy}
              variant="glass"
              onClick={async () => {
                if (driveConnectBusy) return;
                if (!session?.access_token) { setDriveCallbackMessage('Sign in before connecting Google Drive.'); setDriveNoticeVisible(true); return; }
                if (driveState.connected) { setDriveDisconnectOpen(true); return; }
                setDriveConnectBusy(true);
                try {
                  const result = await beginDriveConnection(session.access_token);
                  if (result.error) {
                    setDriveCallbackMessage(result.error);
                    setDriveNoticeVisible(true);
                  }
                  if (result.authorizationUrl) window.location.assign(result.authorizationUrl);
                } finally {
                  setDriveConnectBusy(false);
                }
              }}
              className="min-h-[44px] rounded-full border-[var(--glass-gold-border)]"
            >
              <HardDrive className="w-4 h-4 text-[var(--accent-text)]" aria-hidden="true" />
                <span>{driveState.connected ? 'Google Drive connected' : driveConnectBusy ? 'Connecting Google Drive…' : 'Connect Google Drive'}</span>
            </GlassButton>
            {driveState.connected && (
              <button
                type="button"
                onClick={() => setDriveDisconnectOpen(true)}
                className="min-h-[44px] px-3.5 py-2 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] text-xs font-semibold text-[var(--text-secondary)] inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
              >
                <HardDrive className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Disconnect</span>
              </button>
            )}
          </div>
        </header>

        {(driveNoticeVisible || driveState.connected) && (
          <GlassPanel variant="gold" role="status" className="flex items-start gap-3 text-xs">
            <Info
              className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-semibold text-[var(--text-primary)]">
                Google Drive {driveState.connected ? 'is connected' : driveState.configured ? 'is not connected' : 'requires setup'}
              </p>
              <p className="text-[var(--text-secondary)]">
                {driveCallbackMessage || driveState.phaseNote} Personal memories are private and are not copied to the demo gallery.
              </p>
              {driveState.connected && (
                <p className="text-[11px] text-[var(--text-muted)]">
                  {driveState.googleEmail ? `Connected account: ${driveState.googleEmail}. ` : ''}Folder: {driveState.folderName || 'Aevyra'}. Disconnecting removes Aevyra’s authorization from this account but does not delete existing Drive files.
                </p>
              )}
            </div>
          </GlassPanel>
        )}

        <section aria-label="Memory collection summary" className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="aevyra-glass-inner rounded-[var(--radius-md)] p-3.5 min-w-0">
            <p className="text-[11px] text-[var(--text-muted)]">Total memories</p>
            <p className="mt-1 font-display text-2xl font-semibold text-[var(--text-primary)] font-mono-tabular">{personalMemories.length}</p>
          </div>
          <div className="aevyra-glass-inner rounded-[var(--radius-md)] p-3.5 min-w-0">
            <p className="text-[11px] text-[var(--text-muted)]">Photographs</p>
            <p className="mt-1 font-display text-2xl font-semibold text-[var(--text-primary)] font-mono-tabular">{personalMemories.filter((m) => m.mediaType === 'photo').length}</p>
          </div>
          <div className="aevyra-glass-inner rounded-[var(--radius-md)] p-3.5 min-w-0">
            <p className="text-[11px] text-[var(--text-muted)]">Video notes</p>
            <p className="mt-1 font-display text-2xl font-semibold text-[var(--text-primary)] font-mono-tabular">{personalMemories.filter((m) => m.mediaType === 'video').length}</p>
          </div>
          <div className="aevyra-glass-inner rounded-[var(--radius-md)] p-3.5 min-w-0">
            <p className="text-[11px] text-[var(--text-muted)]">Storage</p>
            <p className="mt-1 text-sm font-semibold text-[var(--accent-text)]">{driveState.connected ? 'Google Drive + local' : 'Browser local'}</p>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{personalMemories.filter((m) => m.cloudDriveFileId).length} backed up · {personalMemories.filter((m) => !m.cloudDriveFileId).length} local only</p>
          </div>
        </section>

        {/* Glass Day & Media Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="max-w-full min-w-0">
            <GlassTabs
              ariaLabel="Filter memories by day"
              value={dayFilter}
              onChange={setDayFilter}
              items={dayTabItems}
            />
          </div>

          <GlassTabs
            ariaLabel="Filter memories by media type"
            value={mediaFilter}
            onChange={setMediaFilter}
            items={[
              {id: 'all', label: 'All Media'},
              {id: 'photo', label: 'Photos'},
              {id: 'video', label: 'Video Clips'},
            ]}
          />
        </div>

        {/* Full-Bleed Photo & Video Glass Gallery */}
        {filteredMemories.length === 0 ? (
          <GlassEmptyState
            icon={<Camera className="w-6 h-6" aria-hidden="true" />}
            title="No archived moments match this filter"
            description="Add a local photo memory, capture moments in Active Journey Mode, or reset filters to view all trips."
            action={
              <>
                <button
                  type="button"
                  onClick={() => handleOpenAddModal('local')}
                  className="aevyra-gold-btn min-h-[44px] px-5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Add Local Memory</span>
                </button>
                {(selectedTripId !== 'all' || dayFilter !== 'all' || mediaFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      handleTripFilterChange('all');
                      setMediaFilter('all');
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                  >
                    Reset Filters
                  </button>
                )}
              </>
            }
          />
        ) : (
          <GlassStaggerContainer className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredMemories.map((mem) => {
              const isPublicPreview =
                Boolean(mem.tripId) &&
                getWorkspace(mem.tripId!).memoryPermissions.publicMemoryIds.includes(mem.id);
              return (
                <GlassStaggerItem key={mem.id}>
                  <article
                    className={`group relative rounded-[var(--radius-glass)] overflow-hidden bg-slate-950 border border-[var(--glass-border)] hover:border-[var(--glass-gold-border)] aevyra-card-glow aspect-[4/3] min-h-[270px] flex flex-col justify-between transition-all duration-300 ${
                      prefs.reducedMotion
                        ? ''
                        : 'hover:-translate-y-1 active:scale-[0.985] sm:active:scale-100'
                    }`}
                  >
                    <div className="absolute inset-0">
                      <DestinationMedia
                        imageUrl={mem.imageUrl}
                        illustrationVariant={mem.illustrationVariant}
                        alt={mem.location}
                        className={
                          prefs.reducedMotion
                            ? ''
                            : 'transition-transform duration-700 ease-out group-hover:scale-[1.06]'
                        }
                      />
                    </div>

                    {/* Scrim & specular highlight */}
                    <div
                      className="absolute inset-0 bg-gradient-to-t from-slate-950/86 via-slate-950/20 to-slate-950/15 pointer-events-none"
                      aria-hidden="true"
                    />
                    <div
                      className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent pointer-events-none"
                      aria-hidden="true"
                    />

                    {/* Top capture indicator & lightbox/delete buttons */}
                    <div className="relative z-10 p-3.5 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/48 backdrop-blur-md border border-white/18 text-[var(--hero-text)] text-[11px] font-medium">
                        {mem.mediaType === 'video' ? (
                          <Film className="w-3.5 h-3.5 text-[var(--accent-earth)]" aria-hidden="true" />
                        ) : (
                          <ImageIcon className="w-3.5 h-3.5 text-[var(--accent-earth)]" aria-hidden="true" />
                        )}
                        <span className="truncate max-w-[170px]">{mem.capturedLabel}</span>
                        <span className="text-[10px] text-[var(--accent-earth)]">{mem.cloudDriveFileId ? 'Cloud-backed' : mem.storageState === 'uploading' ? 'Uploading' : mem.storageState === 'failed' ? 'Backup failed' : 'Local only'}</span>
                      </span>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setLightboxMemoryId(mem.id)}
                          aria-label={`Open ${mem.location} in fullscreen viewer`}
                          className="min-w-[44px] min-h-[44px] rounded-full bg-slate-950/50 backdrop-blur-md border border-white/20 hover:border-[var(--accent-earth)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] flex items-center justify-center text-[var(--hero-text)] hover:text-[var(--accent-earth)] cursor-pointer transition-colors"
                        >
                          <Expand className="w-3.5 h-3.5" />
                        </button>
                        {driveState.connected && !mem.cloudDriveFileId && !mem.isSampleDemo && (
                          <button type="button" onClick={() => void handleBackupMemory(mem)} aria-label={`Back up ${mem.location} to Google Drive`} className="min-w-[44px] min-h-[44px] rounded-full bg-slate-950/50 backdrop-blur-md border border-white/20 hover:border-[var(--accent-earth)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] flex items-center justify-center text-[var(--hero-text)] hover:text-[var(--accent-earth)] cursor-pointer transition-colors"><Upload className="w-3.5 h-3.5" /></button>
                        )}
                        {canDeleteItem(mem) && (
                          <button
                            type="button"
                            onClick={() => setPendingDeleteMem(mem)}
                            aria-label={`Delete memory from ${mem.location}`}
                            className="min-w-[44px] min-h-[44px] rounded-full bg-slate-950/50 backdrop-blur-md border border-white/20 hover:border-red-400/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] flex items-center justify-center text-[var(--hero-text)] hover:text-red-300 cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Crystal-frosted glass caption tray (clickable to open Lightbox) */}
                    <button
                      type="button"
                      onClick={() => setLightboxMemoryId(mem.id)}
                      className="relative z-10 m-3 text-left rounded-[var(--radius-md)] bg-slate-950/50 backdrop-blur-xl backdrop-saturate-[1.35] border border-white/20 shadow-[0_12px_28px_-10px_rgba(2,10,18,0.7),inset_0_1px_0_rgba(255,255,255,0.18)] p-3.5 space-y-1 transition-colors group-hover:border-[var(--glass-gold-border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] cursor-pointer"
                    >
                      <p className="text-[11px] font-medium text-[var(--accent-earth)] truncate">
                        {mem.tripTitle} · Day {mem.dayNumber}
                        {isPublicPreview ? ' · Public Preview' : ''}
                      </p>
                      <h2 className="font-display text-xl font-semibold text-[var(--hero-text)] leading-tight truncate">
                        {mem.location}
                      </h2>
                      <p className="text-xs text-[var(--hero-text)]/88 leading-relaxed line-clamp-2">
                        {mem.caption}
                      </p>
                    </button>
                  </article>
                </GlassStaggerItem>
              );
            })}
          </GlassStaggerContainer>
        )}

        <section aria-labelledby="demo-gallery-title" className="space-y-3">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-[var(--accent-text)]">Curated examples</p>
            <h2 id="demo-gallery-title" className="font-display text-2xl font-semibold text-[var(--text-primary)]">Demo Gallery</h2>
            <p className="text-xs text-[var(--text-muted)]">Sample photographs are separate from your personal memories and are never uploaded or counted as your storage.</p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {demoMemories.map((memory) => (
              <div key={memory.id} className="overflow-hidden rounded-2xl border border-[var(--glass-border-subtle)] bg-[var(--glass-inner-bg)]">
                <DestinationMedia imageUrl={memory.imageUrl} illustrationVariant={memory.illustrationVariant} alt={memory.location} className="aspect-square" />
                <p className="p-2 text-[10px] text-[var(--text-secondary)] truncate">{memory.location}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Full-Screen Glass Lightbox Viewer Modal */}
        <GlassModal
          open={Boolean(lightboxMemory)}
          onClose={() => setLightboxMemoryId(null)}
          size="xl"
          sheetOnMobile={false}
          subtitle={
            lightboxMemory
              ? `${lightboxMemory.tripTitle} · Day ${lightboxMemory.dayNumber} · ${lightboxMemory.capturedLabel}`
              : undefined
          }
          title={lightboxMemory?.location}
        >
          {lightboxMemory && (
            <div className="space-y-4">
              <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-[var(--glass-border)] aspect-[16/10] max-h-[62vh] w-full flex items-center justify-center">
                {lightboxMemory.mediaType === 'video' && cloudMediaUrl ? (
                  <video src={cloudMediaUrl} controls className="w-full h-full object-contain" aria-label={lightboxMemory.location} />
                ) : lightboxMemory.mediaType === 'video' ? (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-3 px-6 text-center text-[var(--hero-text)]">
                    <Film className="w-10 h-10 text-[var(--accent-earth)]" aria-hidden="true" />
                    <p className="text-sm font-semibold">Video note preview unavailable</p>
                    <p className="max-w-sm text-xs text-[var(--hero-text)]/75">
                      This local prototype stores a video memory note and cover image only; no playable video file is uploaded or synchronized.
                    </p>
                  </div>
                ) : (
                  <DestinationMedia
                    imageUrl={cloudMediaUrl || lightboxMemory.imageUrl}
                    illustrationVariant={lightboxMemory.illustrationVariant}
                    alt={lightboxMemory.location}
                    className="w-full h-full object-contain"
                  />
                )}

                {filteredMemories.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => stepLightbox(-1)}
                      aria-label="Previous memory"
                      className="absolute left-3 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-full bg-slate-950/60 backdrop-blur-md border border-white/25 hover:border-[var(--accent-earth)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-[var(--hero-text)] flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => stepLightbox(1)}
                      aria-label="Next memory"
                      className="absolute right-3 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-full bg-slate-950/60 backdrop-blur-md border border-white/25 hover:border-[var(--accent-earth)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-[var(--hero-text)] flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </>
                )}

                <div className="absolute bottom-3 right-3 px-3 py-1 rounded-full bg-slate-950/65 backdrop-blur-md border border-white/20 text-[11px] font-mono-tabular text-[var(--hero-text)]">
                  {lightboxIndex + 1} / {filteredMemories.length}
                </div>
              </div>

              <div className="rounded-2xl aevyra-glass-inner p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <GlassBadge
                      variant="accent"
                      icon={
                        lightboxMemory.mediaType === 'video' ? (
                          <Film className="w-3 h-3" />
                        ) : (
                          <ImageIcon className="w-3 h-3" />
                        )
                      }
                    >
                      {lightboxMemory.mediaType === 'video' ? 'Video Clip' : 'Photograph'}
                    </GlassBadge>
                    <span className="text-xs text-[var(--text-muted)] inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                      <span>{lightboxMemory.location}</span>
                    </span>
                  </div>
                  <p className="text-sm text-[var(--text-primary)] leading-relaxed">
                    {lightboxMemory.caption}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {lightboxMemory.cloudDriveFileId && session?.access_token && (
                    <button type="button" onClick={async () => { try { const blob = await downloadDriveFile(session.access_token, lightboxMemory.cloudDriveFileId!); const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = lightboxMemory.cloudFileName || `aevyra-${lightboxMemory.id}`; anchor.click(); URL.revokeObjectURL(url); } catch (error) { setDriveNoticeVisible(true); setDriveCallbackMessage(error instanceof Error ? error.message : 'Download failed.'); } }} className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner hover:border-[var(--accent-earth)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"><Download className="w-3.5 h-3.5" />Download</button>
                  )}
                  {canDeleteItem(lightboxMemory) && (
                    <button type="button" onClick={() => setPendingDeleteMem(lightboxMemory)} className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner hover:border-red-400/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] text-xs font-semibold text-red-600 dark:text-red-300 inline-flex items-center gap-1.5 cursor-pointer transition-colors"><Trash2 className="w-3.5 h-3.5" aria-hidden="true" /><span>Delete Memory</span></button>
                  )}
                </div>
              </div>
            </div>
          )}
        </GlassModal>

        {/* Delete Confirmation Modal */}
        <GlassModal
          open={Boolean(pendingDeleteMem)}
          onClose={() => setPendingDeleteMem(null)}
          size="sm"
          subtitle="Remove Local Archive Item"
          title="Delete this travel memory?"
        >
          {pendingDeleteMem && (
            <div className="space-y-4 text-xs">
              <p className="text-[var(--text-secondary)] leading-relaxed">
                This permanently removes{' '}
                <strong className="text-[var(--text-primary)]">{pendingDeleteMem.location}</strong>{' '}
                from your local browser archive.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingDeleteMem(null)}
                  className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] text-[var(--text-primary)] font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  className="min-h-[44px] px-4 py-2 rounded-full bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                >
                  Delete Memory
                </button>
              </div>
            </div>
          )}
        </GlassModal>

        {/* Add Local Memory Modal */}
        <GlassModal
          open={driveDisconnectOpen}
          onClose={() => { if (!driveBusy) setDriveDisconnectOpen(false); }}
          size="sm"
          subtitle="Authorization only"
          title="Disconnect Google Drive?"
        >
          <div className="space-y-4 text-xs">
            <p className="text-[var(--text-secondary)] leading-relaxed">This removes Aevyra’s authorization and stored connection credentials. Existing Drive files, folders, Drive mappings, memories and trips are preserved.</p>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={driveBusy} onClick={() => setDriveDisconnectOpen(false)} className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] text-[var(--text-primary)] font-semibold cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]">Cancel</button>
              <button type="button" disabled={driveBusy} onClick={() => void handleDisconnectDrive()} className="min-h-[44px] px-4 py-2 rounded-full bg-red-600 hover:bg-red-700 text-white font-semibold cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]">{driveBusy ? 'Disconnecting…' : 'Disconnect Google Drive'}</button>
            </div>
          </div>
        </GlassModal>

        <GlassModal
          open={addModalOpen}
          onClose={() => setAddModalOpen(false)}
          size="md"
          subtitle={memoryStorageMode === 'cloud' ? 'Original media · Private Google Drive backup' : 'Stored locally in this browser'}
          title={memoryStorageMode === 'cloud' ? 'Upload a Travel Memory' : 'Add a Travel Memory'}
        >
          <form onSubmit={handleSaveMemory} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block space-y-1 sm:col-span-2">
                <span className="font-semibold text-[var(--text-secondary)]">Trip</span>
                <select
                  value={newTripId}
                  onChange={(e) => setNewTripId(e.target.value)}
                  className={`${GLASS_INPUT_CLASS} min-h-[44px] [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
                >
                  {trips.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="font-semibold text-[var(--text-secondary)]">Trip Day</span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={newDayNumber}
                  onChange={(e) => setNewDayNumber(Math.max(1, Number(e.target.value) || 1))}
                  className={`${GLASS_INPUT_CLASS} min-h-[44px] font-mono-tabular`}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block space-y-1 sm:col-span-2">
                <span className="font-semibold text-[var(--text-secondary)]">Location</span>
                <input
                  type="text"
                  required
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  placeholder="e.g., Pangong Lake Dawn Shore"
                  className={`${GLASS_INPUT_CLASS} min-h-[44px]`}
                />
              </label>

              <label className="block space-y-1">
                <span className="font-semibold text-[var(--text-secondary)]">Media Type</span>
                <select
                  value={newMediaType}
                  onChange={(e) => setNewMediaType(e.target.value as 'photo' | 'video')}
                  className={`${GLASS_INPUT_CLASS} [&>option]:bg-[var(--background)] [&>option]:text-[var(--text-primary)]`}
                >
                  <option value="photo">Photograph</option>
                  <option value="video">Video Clip Note</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1">
              <span className="font-semibold text-[var(--text-secondary)]">Caption / Note</span>
              <textarea
                required
                rows={3}
                value={newCaption}
                onChange={(e) => setNewCaption(e.target.value)}
                placeholder="Write a brief memory from this stop..."
                className={`${GLASS_INPUT_CLASS} resize-none`}
              />
            </label>

            <div className="rounded-2xl aevyra-glass-inner p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[var(--text-primary)]">
                    {memoryStorageMode === 'cloud' ? 'Photo or Video for Google Drive' : 'Optional Local Photo Attachment'}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {memoryStorageMode === 'cloud' ? 'Original files up to 100 MB upload only after Google Drive confirms the connection.' : 'This option keeps the memory local; use Upload Memory for Google Drive backup.'}
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm,video/x-m4v"
                  onChange={(e) => void handleFileChange(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] px-3.5 py-1.5 rounded-full aevyra-glass-inner border-[var(--glass-gold-border)] hover:bg-[var(--glass-hover)] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                >
                  <Upload className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
                  <span>{selectedFile ? 'Change File' : 'Choose File'}</span>
                </button>
              </div>
              {selectedFileName && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]" aria-live="polite">
                  <span className="min-w-0 truncate text-[var(--text-secondary)]">
                    {selectedFileName} · {selectedFileSize ? `${(selectedFileSize / 1024).toFixed(1)} KB` : 'size unavailable'}
                  </span>
                  <span className={localPreviewState === 'ready' ? 'text-[var(--status-success)]' : 'text-[var(--text-muted)]'}>
                    {localPreviewState === 'processing' ? 'Preparing local preview…' : localPreviewState === 'ready' ? 'Local preview ready' : localPreviewState === 'error' ? 'Preview unavailable' : 'Selected'}
                  </span>
                </div>
              )}
              {uploadError && (
                <p role="alert" className="text-[11px] text-amber-700 dark:text-amber-300">{uploadError}</p>
              )}
              {driveUploadProgress !== null && (
                <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--accent-text)]" role="status"><span>Uploading to private Google Drive… {driveUploadProgress}%</span><button type="button" onClick={() => uploadAbortRef.current?.abort()} className="min-h-[44px] px-2.5 rounded-full aevyra-glass-inner cursor-pointer">Cancel upload</button></div>
              )}
              {newImageDataUrl && (
                <div className="relative h-32 rounded-xl overflow-hidden border border-[var(--glass-border)]">
                  <img
                    src={newImageDataUrl}
                    alt="Selected memory preview"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-full aevyra-glass-inner hover:bg-[var(--glass-hover)] font-semibold text-[var(--text-secondary)] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="aevyra-gold-btn min-h-[44px] px-5 py-2 rounded-full font-semibold inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
              >
                <Camera className="w-4 h-4" aria-hidden="true" />
                <span>Save Memory</span>
              </button>
            </div>
          </form>
        </GlassModal>
      </div>
    </CinematicBackground>
  );
}
