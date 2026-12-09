import { useState, useCallback, useEffect, useRef, useMemo, createElement } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useDeviceData } from '@/models/devices/hooks';
import { onTypedEvent } from '@/lib/socket-client';
import { fetchAuthBlob } from '@/lib/api-client';
import type { DeviceOutletContext, FileEntry } from '@/shared/types';
import { useAutoFetch } from '@/hooks/useAutoFetch';
import { DevicePageHeader, ErrorAlert, EmptyState } from '@/models/devices/components/shared';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogBody, DialogFooter } from '@/components/ui/dialog';
import { toast } from '@/components/ui/toast-store';
import { SearchInput } from '@/components/ui/search-input';
import { Checkbox } from '@/components/ui/checkbox';
import { AuthImage } from '@/components/AuthMedia';
import {
  FolderOpen,
  Download,
  Upload,
  Trash2,
  Pencil,
  Lock,
  Unlock,
  ArrowLeft,
  Folder,
  FileText,
  FileImage,
  Search,
  Info,
  Copy,
  Scissors,
  ClipboardPaste,
  Home,
  ChevronRight,
  MoreVertical,
  LayoutGrid,
  List as ListIcon,
  HardDrive,
  Loader2,
  X,
  AlertTriangle,
  FolderPlus,
  Eye,
  EyeOff,
} from 'lucide-react';
import { formatBytes, cn, timeAgo, getExt, getFileIcon, getFileCategory } from '@/shared/utils';
import { filesApi } from '@/models/files/api';

interface FilesState {
  entries: FileEntry[];
  path: string;
  root: string;
  error: string | null;
}
interface FilesPayload {
  action: string;
  path?: string;
  root?: string;
  entries?: FileEntry[];
  success?: boolean;
  error?: string;
  transferId?: number;
  fileId?: number;
  name?: string;
  size?: number;
  sha256?: string;
  results?: FileEntry[];
  total?: number;
  capped?: boolean;
  timedOut?: boolean;
  query?: string;
  isDir?: boolean;
}

type SortKey = 'name' | 'size' | 'date';
type ViewMode = 'list' | 'grid';
type MenuSource = 'row' | 'button';

const MENU_WIDTH = 192;
const MENU_OFFSET = 4;

function formatDate(ts: number | string): string {
  const d = new Date(typeof ts === 'string' ? parseInt(ts) : ts);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatDateTime(ts: number | string): string {
  const d = new Date(typeof ts === 'string' ? parseInt(ts) : ts);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleString();
}

function TypeIcon({ name, image, className }: { name: string; image: boolean; className?: string }) {
  return createElement(image ? FileImage : getFileIcon(name), { className });
}

function buildBreadcrumbs(path: string, root: string): { label: string; path: string }[] {
  if (!path) return [{ label: 'Storage', path: root }];
  const crumbs: { label: string; path: string }[] = [{ label: 'Storage', path: root }];
  if (root && (path === root || path.startsWith(`${root}/`))) {
    const rel = path.slice(root.length).split('/').filter(Boolean);
    let current = root;
    for (const part of rel) {
      current = `${current}/${part}`;
      crumbs.push({ label: part, path: current });
    }
    return crumbs;
  }
  const isAbs = path.startsWith('/');
  let current = '';
  for (const part of path.split('/').filter(Boolean)) {
    current = current ? `${current}/${part}` : isAbs ? `/${part}` : part;
    crumbs.push({ label: part, path: current });
  }
  return crumbs;
}

export default function FilesPage() {
  const { clientId, online } = useOutletContext<DeviceOutletContext>();
  const [currentPath, setCurrentPath] = useState('');
  const [rootPath, setRootPath] = useState('');
  const infoTargetRef = useRef<string | null>(null);
  const readTargetRef = useRef<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>(() => (localStorage.getItem('files-sortKey') as SortKey) || 'name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(
    () => (localStorage.getItem('files-sortDir') as 'asc' | 'desc') || 'asc',
  );
  const [viewMode, setViewMode] = useState<ViewMode>(
    () => (localStorage.getItem('files-viewMode') as ViewMode) || 'list',
  );
  const [showHidden, setShowHidden] = useState(() => localStorage.getItem('files-showHidden') === 'true');
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<FileEntry[] | null>(null);

  const [selectedFile, setSelectedFile] = useState<FileEntry | null>(null);
  const [selectedSet, setSelectedSet] = useState<Set<string>>(new Set());
  const [newName, setNewName] = useState('');
  const [password, setPassword] = useState('');
  const [modal, setModal] = useState<
    'none' | 'rename' | 'encrypt' | 'decrypt' | 'mkdir' | 'info' | 'delete' | 'delete-batch' | 'preview' | 'text'
  >('none');
  const [infoData, setInfoData] = useState<Record<string, unknown> | null>(null);
  const [infoLoading, setInfoLoading] = useState(false);
  const [textPreview, setTextPreview] = useState<{
    name: string;
    content: string;
    size: number;
    read: number;
    truncated: boolean;
  } | null>(null);
  const [textLoading, setTextLoading] = useState(false);
  const [storageInfo, setStorageInfo] = useState<{ total: number; free: number } | null>(null);

  const [clipboard, setClipboard] = useState<{ entry: FileEntry; op: 'copy' | 'move' } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [downloading, setDownloading] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; file: FileEntry; source: MenuSource } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [thumbnailCache, setThumbnailCache] = useState<Map<string, number>>(new Map());

  const { data, loading, error, refresh, lastUpdated, send, commandStatus, commandSummary } = useDeviceData<
    FilesState,
    FilesPayload
  >({
    clientId,
    page: 'files',
    eventName: 'client:files',
    extractSnapshot: (d) => ({
      entries: Array.isArray(d.list) ? d.list : [],
      path: (d.path as string) || '',
      root: (d.root as string) || '',
      error: (d.error as string) || null,
    }),
    initialValue: { entries: [], path: '', root: '', error: null },
    skipRefreshOnActions: new Set([
      'list',
      'download',
      'download_end',
      'upload',
      'thumbnail',
      'thumbnail_end',
      'search',
      'info',
      'read',
      'delete',
      'rename',
      'mkdir',
      'copy',
      'move',
      'encrypt',
      'decrypt',
      'write',
      'error',
    ]),
    reducer: (s, p) => {
      if (p.action === 'list' && p.entries) return { entries: p.entries, path: p.path ?? s.path, root: p.root || s.root, error: null };
      if (p.action === 'error' && p.error) return { ...s, error: p.error };
      if (p.success === true) return { ...s, error: null };
      return s;
    },
  });

  const { entries } = data;
  useEffect(() => {
    if (data.path) setCurrentPath(data.path);
  }, [data.path]);
  useEffect(() => {
    if (data.root) setRootPath(data.root);
  }, [data.root]);

  useAutoFetch({
    hasData: entries.length > 0,
    commandStatus,
    fetchFn: async () => {
      if (online) await fetchList('');
    },
  });

  useEffect(() => {
    localStorage.setItem('files-sortKey', sortKey);
  }, [sortKey]);
  useEffect(() => {
    localStorage.setItem('files-sortDir', sortDir);
  }, [sortDir]);
  useEffect(() => {
    localStorage.setItem('files-viewMode', viewMode);
  }, [viewMode]);
  useEffect(() => {
    localStorage.setItem('files-showHidden', String(showHidden));
  }, [showHidden]);

  useEffect(() => {
    if (online && currentPath && entries.length > 0) {
      send('files', 'info', { path: currentPath }).catch(() => {});
    }
  }, [online, currentPath, entries.length, send]);

  useEffect(() => {
    const unsub = onTypedEvent('client:files', (cid: string, p: FilesPayload) => {
      if (cid !== clientId) return;
      if (p.action === 'info' && p.isDir === true) {
        const info = p as unknown as Record<string, unknown>;
        if (typeof info.totalSpace === 'number' && typeof info.freeSpace === 'number') {
          setStorageInfo({ total: info.totalSpace as number, free: info.freeSpace as number });
        }
      }
      if (p.action === 'read') {
        const r = p as unknown as {
          path?: string;
          name?: string;
          content?: string;
          size?: number;
          read?: number;
          truncated?: boolean;
        };
        if (r.path !== readTargetRef.current) return;
        setTextPreview({
          name: r.name || '',
          content: r.content || '',
          size: r.size || 0,
          read: r.read || 0,
          truncated: r.truncated || false,
        });
        setTextLoading(false);
      }
    });
    return unsub;
  }, [clientId]);

  const fetchList = useCallback(
    async (path?: string) => {
      if (!online) return;
      try {
        await send('files', 'list', { path: path ?? currentPath, showHidden });
      } catch {}
    },
    [send, online, currentPath, showHidden],
  );

  const handleRefresh = useCallback(async () => {
    await refresh();
    if (online) await fetchList(currentPath);
  }, [refresh, fetchList, online, currentPath]);

  useEffect(() => {
    if (online) fetchList(currentPath);
  }, [showHidden, online, currentPath, fetchList]);

  useEffect(() => {
    const unsub = onTypedEvent('client:files', (cid: string, p: FilesPayload) => {
      if (cid !== clientId) return;
      if (p.action === 'download_end' && p.name) {
        const key = p.path || p.name;
        setDownloading((prev) => {
          const n = new Set(prev);
          n.delete(key);
          return n;
        });
        setProgress((prev) => {
          const n = { ...prev };
          delete n[key];
          return n;
        });

        if (p.fileId) {
          const downloadUrl = `/api/files/downloads/${clientId}/${p.fileId}`;
          fetchAuthBlob(downloadUrl).then((blob) => {
            if (!blob) {
              toast.error('Download failed', 'Could not retrieve the file from the server.');
              return;
            }
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = p.name || 'download';
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            toast.success('Downloaded', `${p.name} (${formatBytes(p.size || 0)})`);
          });
        }
      }

      if (p.action === 'upload_end') {
        if (p.success === false) {
          toast.error('Upload to device failed', p.error || p.name || 'The file could not be written on the device.');
        } else {
          toast.success('File landed on device', `${p.name || 'File'} written to ${p.path || 'device'}`);
          fetchList();
        }
      }

      if (p.action === 'search') {
        setSearchResults(Array.isArray(p.results) ? p.results : []);
        setSearching(false);
      }
      if (p.action === 'error' && p.error) {
        setSearching(false);
        toast.error('Error', p.error);

        setDownloading(new Set());
        setProgress({});
      }
      if (p.action === 'thumbnail_end' && p.fileId && p.path) {
        setThumbnailCache((prev) => new Map(prev).set(p.path!, p.fileId!));
      }
      if (
        p.success === true &&
        ['delete', 'rename', 'mkdir', 'copy', 'move', 'encrypt', 'decrypt', 'write'].includes(p.action)
      ) {
        if (clipboard && p.action === 'move') setClipboard(null);
        fetchList();
      }
    });
    return unsub;
  }, [clientId, currentPath, fetchList, clipboard]);

  const navigateTo = useCallback(
    async (path: string) => {
      setSearchResults(null);
      setSearchQuery('');
      setSelectedSet(new Set());
      setCurrentPath(path);
      if (online) {
        try {
          await send('files', 'list', { path, showHidden });
        } catch {}
      }
    },
    [send, online, showHidden],
  );

  const navigateUp = useCallback(async () => {
    if (!currentPath) return;
    if (rootPath && currentPath === rootPath) return;
    const parent = currentPath.split('/').slice(0, -1).join('/');
    if (rootPath && currentPath.startsWith(`${rootPath}/`) && parent.length < rootPath.length) {
      await navigateTo(rootPath);
      return;
    }
    await navigateTo(parent || '');
  }, [currentPath, rootPath, navigateTo]);

  const breadcrumbs = useMemo(() => buildBreadcrumbs(currentPath, rootPath), [currentPath, rootPath]);

  const sortedEntries = useMemo(() => {
    const list = searchResults ?? entries;
    const sorted = [...list].sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      let cmp = 0;
      if (sortKey === 'name') cmp = a.name.localeCompare(b.name);
      else if (sortKey === 'size') cmp = (a.size || 0) - (b.size || 0);
      else if (sortKey === 'date') {
        const toMillis = (v: unknown): number => {
          if (v == null) return 0;
          if (typeof v === 'number') return v;
          const s = String(v);
          if (/^\d+$/.test(s)) return parseInt(s, 10);
          const d = new Date(s);
          return Number.isFinite(d.getTime()) ? d.getTime() : 0;
        };
        const da = toMillis(a.lastModified);
        const db = toMillis(b.lastModified);
        cmp = da - db;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return sorted;
  }, [entries, searchResults, sortKey, sortDir]);

  const totalSize = useMemo(
    () => entries.filter((e) => !e.isDir).reduce((sum, e) => sum + (e.size || 0), 0),
    [entries],
  );
  const fileCount = useMemo(() => entries.filter((e) => !e.isDir).length, [entries]);
  const dirCount = useMemo(() => entries.filter((e) => e.isDir).length, [entries]);

  const toggleSort = useCallback(
    (key: SortKey) => {
      if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      else {
        setSortKey(key);
        setSortDir('asc');
      }
    },
    [sortKey],
  );

  const downloadFile = useCallback(
    async (file: FileEntry) => {
      setContextMenu(null);

      setDownloading((prev) => new Set(prev).add(file.path));
      try {
        await send('files', 'download', { path: file.path });
      } catch {
        setDownloading((prev) => {
          const n = new Set(prev);
          n.delete(file.path);
          return n;
        });
      }
    },
    [send],
  );

  const requestThumbnail = useCallback(
    (file: FileEntry) => {
      if (thumbnailCache.has(file.path)) return;
      if (file.isDir || file.encrypted || getFileCategory(file.name) !== 'image') return;
      send('files', 'thumbnail', { path: file.path }).catch(() => {});
    },
    [send, thumbnailCache],
  );

  const deleteFile = useCallback(async () => {
    if (!selectedFile) return;
    try {
      await send('files', 'delete', { path: selectedFile.path });
    } catch {}
    setModal('none');
    setSelectedFile(null);
  }, [send, selectedFile]);

  const batchDelete = useCallback(async () => {
    const paths = sortedEntries.filter((e) => selectedSet.has(e.path)).map((e) => e.path);
    for (const path of paths) {
      try {
        await send('files', 'delete', { path });
      } catch {}
    }
    setModal('none');
    setSelectedSet(new Set());
  }, [send, sortedEntries, selectedSet]);

  const renameFile = useCallback(async () => {
    if (!selectedFile || !newName) return;
    try {
      await send('files', 'rename', { path: selectedFile.path, newName });
    } catch {}
    setModal('none');
    setNewName('');
    setSelectedFile(null);
  }, [send, selectedFile, newName]);

  const encryptFile = useCallback(async () => {
    if (!selectedFile || !password) return;
    try {
      await send('files', 'encrypt', { path: selectedFile.path, password });
    } catch {}
    setModal('none');
    setPassword('');
    setSelectedFile(null);
  }, [send, selectedFile, password]);

  const decryptFile = useCallback(async () => {
    if (!selectedFile || !password) return;
    try {
      await send('files', 'decrypt', { path: selectedFile.path, password });
    } catch {}
    setModal('none');
    setPassword('');
    setSelectedFile(null);
  }, [send, selectedFile, password]);

  const mkdir = useCallback(async () => {
    if (!newName) return;
    const newPath = currentPath ? `${currentPath}/${newName}` : newName;
    try {
      await send('files', 'mkdir', { path: newPath });
    } catch {}
    setModal('none');
    setNewName('');
  }, [send, currentPath, newName]);

  const showInfo = useCallback(
    async (file: FileEntry) => {
      setContextMenu(null);
      setSelectedFile(file);
      setModal('info');
      setInfoLoading(true);
      setInfoData(null);
      infoTargetRef.current = file.path;
      try {
        await send('files', 'info', { path: file.path });
      } catch {}
    },
    [send],
  );

  useEffect(() => {
    const unsub = onTypedEvent('client:files', (cid: string, p: FilesPayload) => {
      if (cid !== clientId || p.action !== 'info') return;
      if (!infoTargetRef.current || p.path !== infoTargetRef.current) return;
      setInfoData(p as unknown as Record<string, unknown>);
      setInfoLoading(false);
    });
    return unsub;
  }, [clientId]);

  const copyFile = useCallback((file: FileEntry) => {
    setContextMenu(null);
    setClipboard({ entry: file, op: 'copy' });
    toast.success('Copied', file.name);
  }, []);

  const cutFile = useCallback((file: FileEntry) => {
    setContextMenu(null);
    setClipboard({ entry: file, op: 'move' });
    toast.success('Cut', file.name);
  }, []);

  const pasteFile = useCallback(async () => {
    if (!clipboard) return;
    const dst = currentPath ? `${currentPath}/${clipboard.entry.name}` : clipboard.entry.name;
    try {
      await send('files', clipboard.op, { src: clipboard.entry.path, dst });
      if (clipboard.op === 'move') setClipboard(null);
    } catch {}
  }, [clipboard, currentPath, send]);

  const handleSearch = useCallback(async () => {
    if (!searchQuery.trim()) {
      setSearchResults(null);
      return;
    }
    setSearching(true);
    try {
      await send('files', 'search', { path: currentPath, query: searchQuery, showHidden });
    } catch {
      setSearching(false);
    }
  }, [send, currentPath, searchQuery, showHidden]);

  const handleUpload = useCallback(
    async (files: FileList | File[]) => {
      const fileList = Array.from(files);
      if (fileList.length === 0) return;
      setUploading(true);
      setUploadProgress(0);

      let succeeded = 0;
      const failures: string[] = [];
      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        try {
          await filesApi.pushToDevice(clientId, currentPath, file, (progress) => {
            if (progress.total)
              setUploadProgress(Math.round(((i + progress.loaded / progress.total) / fileList.length) * 100));
          });
          succeeded++;
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'unknown error';
          failures.push(`${file.name}: ${msg}`);
        }
      }
      setUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (succeeded === fileList.length) {
        toast.success('Upload complete', `${succeeded} file${succeeded === 1 ? '' : 's'} uploaded`);
      } else if (succeeded === 0) {
        toast.error(
          'Upload failed',
          `All ${fileList.length} file${fileList.length === 1 ? '' : 's'} failed. ${failures[0] || ''}`,
        );
      } else {
        toast.warning('Upload partial', `${succeeded}/${fileList.length} succeeded. ${failures.length} failed.`);
      }
      fetchList();
    },
    [clientId, currentPath, fetchList],
  );

  const handleFileInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files) handleUpload(e.target.files);
    },
    [handleUpload],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      if (e.dataTransfer.files) handleUpload(e.dataTransfer.files);
    },
    [handleUpload],
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  }, []);

  const dragCounterRef = useRef(0);
  const dropZoneRef = useRef<HTMLDivElement | null>(null);

  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current++;
    setDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current--;
    if (dragCounterRef.current > 0) return;

    const rt = e.relatedTarget as Node | null;
    if (rt && dropZoneRef.current?.contains(rt)) return;
    setDragOver(false);
  }, []);

  const toggleSelect = useCallback((file: FileEntry) => {
    setSelectedSet((prev) => {
      const n = new Set(prev);
      if (n.has(file.path)) n.delete(file.path);
      else n.add(file.path);
      return n;
    });
  }, []);

  const selectAll = useCallback(() => {
    setSelectedSet(new Set(sortedEntries.map((e) => e.path)));
  }, [sortedEntries]);

  const clearSelection = useCallback(() => setSelectedSet(new Set()), []);

  const readTextFile = useCallback(
    async (file: FileEntry) => {
      setContextMenu(null);
      setSelectedFile(file);
      setTextLoading(true);
      setTextPreview(null);
      setModal('text');
      readTargetRef.current = file.path;
      try {
        await send('files', 'read', { path: file.path, maxBytes: 262144 });
      } catch {
        setTextLoading(false);
      }
    },
    [send],
  );

  const openFile = useCallback(
    (file: FileEntry) => {
      if (file.isDir) {
        navigateTo(file.path);
      } else if (!file.encrypted && getFileCategory(file.name) === 'image') {
        setSelectedFile(file);
        setModal('preview');

        requestThumbnail(file);
      } else {
        const ext = getExt(file.name);
        const isText = [
          'txt',
          'md',
          'json',
          'xml',
          'csv',
          'log',
          'js',
          'ts',
          'py',
          'java',
          'c',
          'cpp',
          'go',
          'rs',
          'sh',
          'html',
          'css',
          'yml',
          'yaml',
          'ini',
          'conf',
          'properties',
        ].includes(ext);
        if (isText && !file.encrypted) {
          readTextFile(file);
        } else {
          setSelectedFile(file);
          setModal('preview');
        }
      }
    },
    [navigateTo, readTextFile, requestThumbnail],
  );

  const handleContextMenu = useCallback((e: React.MouseEvent, file: FileEntry) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, file, source: 'row' });
  }, []);

  const openActionsMenu = useCallback((e: React.MouseEvent, file: FileEntry) => {
    e.stopPropagation();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setContextMenu((prev) =>
      prev && prev.source === 'button' && prev.file.path === file.path
        ? null
        : { x: rect.right - MENU_WIDTH, y: rect.bottom + MENU_OFFSET, file, source: 'button' },
    );
  }, []);

  useEffect(() => {
    const onClick = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    const unsub = onTypedEvent(
      'client:connect',
      (cid: string) => {
        if (cid !== clientId) return;
        fetchList(currentPath);
      },
      clientId,
    );
    return unsub;
  }, [clientId, fetchList, currentPath]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'r' && e.key !== 'R') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (modal !== 'none') return;
      e.preventDefault();
      handleRefresh();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleRefresh, modal]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (modal !== 'none') return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        if (selectedSet.size > 0) clearSelection();
        else if (searchResults) {
          setSearchResults(null);
          setSearchQuery('');
        }
      }
      if (e.ctrlKey && e.key === 'a') {
        e.preventDefault();
        selectAll();
      }
      if (e.key === 'Enter' && selectedSet.size === 1) {
        const file = sortedEntries.find((f) => selectedSet.has(f.path));
        if (file) openFile(file);
      }
      if (e.key === 'Delete' && selectedSet.size > 0) {
        e.preventDefault();
        setModal('delete-batch');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal, selectedSet, searchResults, sortedEntries, selectAll, clearSelection, openFile]);

  const closeModal = useCallback(() => {
    setModal('none');
    setSelectedFile(null);
    setNewName('');
    setPassword('');
    infoTargetRef.current = null;
    readTargetRef.current = null;
  }, []);

  const busy = uploading || searching;
  const selectedCount = selectedSet.size;
  const previewIsImage =
    !!selectedFile && !selectedFile.encrypted && getFileCategory(selectedFile.name) === 'image';

  return (
    <div
      ref={(node) => {
        containerRef.current = node;
        dropZoneRef.current = node;
      }}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      className={cn('space-y-4 transition-colors', dragOver && 'ring-2 ring-primary ring-offset-2 rounded-xl')}
    >
      <DevicePageHeader
        title="Files"
        subtitle={`${dirCount} folders · ${fileCount} files · ${formatBytes(totalSize)}${lastUpdated ? ` · Updated ${timeAgo(lastUpdated)}` : ''}`}
        actions={[
          {
            label: showHidden ? 'Hide hidden' : 'Show hidden',
            icon: showHidden ? EyeOff : Eye,
            onClick: () => setShowHidden((v) => !v),
            disabled: !online || busy,
            variant: 'outline',
          },
          {
            label: 'New Folder',
            icon: FolderPlus,
            onClick: () => {
              setNewName('');
              setModal('mkdir');
            },
            disabled: !online || busy,
            variant: 'outline',
          },
          {
            label: 'Upload',
            icon: Upload,
            onClick: () => fileInputRef.current?.click(),
            disabled: !online || busy,
            variant: 'outline',
          },
        ]}
        refresh={handleRefresh}
        loading={loading}
        commandStatus={commandStatus}
        commandSummary={commandSummary}
      />

      <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleFileInput} />

      {storageInfo && storageInfo.total > 0 && (
        <Card variant="inset" className="px-3 py-2 animate-in-fast">
          <div className="flex items-center gap-3">
            <div className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/10">
              <div className="absolute inset-0 rounded-md bg-primary/15 blur-md" aria-hidden="true" />
              <HardDrive className="relative h-3.5 w-3.5 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Device Storage</span>
                <span className="text-[11px] text-muted-foreground tabular-nums font-mono">
                  {formatBytes(storageInfo.total - storageInfo.free)} / {formatBytes(storageInfo.total)}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <div
                  className={cn(
                    'h-full rounded-full transition-[width] duration-500 ease-out',
                    (storageInfo.total - storageInfo.free) / storageInfo.total > 0.9
                      ? 'bg-gradient-to-r from-destructive to-destructive/60'
                      : 'bg-gradient-to-r from-primary to-primary/60',
                  )}
                  style={{
                    width: `${Math.min(100, Math.round(((storageInfo.total - storageInfo.free) / storageInfo.total) * 100))}%`,
                  }}
                />
              </div>
            </div>
            <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums font-mono">
              {formatBytes(storageInfo.free)} free
            </span>
          </div>
        </Card>
      )}

      {dragOver && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-primary/10 backdrop-blur-sm animate-fade-in">
          <div className="animate-scale-in rounded-xl border-2 border-dashed border-primary bg-card/95 p-8 text-center shadow-elevation-4">
            <div className="relative mx-auto mb-3 h-12 w-12">
              <div
                className="absolute inset-0 rounded-full bg-primary/30 blur-xl animate-pulse-soft"
                aria-hidden="true"
              />
              <div className="relative flex h-12 w-12 items-center justify-center rounded-xl border border-primary/30 bg-primary/10">
                <Upload className="h-6 w-6 text-primary" />
              </div>
            </div>
            <p className="text-lg font-medium">Drop files to upload</p>
            <p className="mt-1 font-mono text-xs text-muted-foreground">{currentPath || 'root'}</p>
          </div>
        </div>
      )}

      {(error || data.error) && <ErrorAlert message={data.error || error!} onRetry={handleRefresh} />}

      {uploading && (
        <Card variant="inset" className="px-3 py-2.5 animate-in-fast">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              <span className="font-medium">Uploading...</span>
            </div>
            <span className="font-mono text-sm font-medium tabular-nums">{uploadProgress}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div
              className="h-full rounded-full bg-gradient-to-r from-primary to-primary/60 transition-[width] duration-200 ease-out"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </Card>
      )}

      {busy && !uploading && (
        <div className="flex items-center gap-2 rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          {searching ? 'Searching...' : 'Processing...'}
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="space-y-3 border-b border-hairline p-3">
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon-sm"
              className="shrink-0"
              onClick={navigateUp}
              disabled={!currentPath || (!!rootPath && currentPath === rootPath) || !!searchResults}
              data-tooltip="Up one level"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </Button>
            <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto font-mono text-xs">
              {breadcrumbs.map((crumb, i) => (
                <div key={i} className="flex shrink-0 items-center gap-0.5">
                  {i > 0 && <ChevronRight className="h-3 w-3 text-muted-foreground/40" />}
                  <button
                    onClick={() => navigateTo(crumb.path)}
                    className={cn(
                      'rounded px-1.5 py-0.5 transition-colors hover:bg-muted',
                      i === breadcrumbs.length - 1 ? 'font-medium text-primary' : 'text-muted-foreground',
                    )}
                  >
                    {i === 0 ? <Home className="inline h-3.5 w-3.5" /> : crumb.label}
                  </button>
                </div>
              ))}
            </div>
            <Tabs className="shrink-0">
              <TabsList className="h-7">
                <TabsTrigger
                  active={viewMode === 'list'}
                  onClick={() => setViewMode('list')}
                  className="px-2 py-0.5"
                  data-tooltip="List view"
                >
                  <ListIcon className="h-3.5 w-3.5" />
                </TabsTrigger>
                <TabsTrigger
                  active={viewMode === 'grid'}
                  onClick={() => setViewMode('grid')}
                  className="px-2 py-0.5"
                  data-tooltip="Grid view"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex min-w-[200px] flex-1 items-center gap-2">
              <SearchInput
                placeholder="Search this folder..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSearch();
                }}

                onClear={() => {
                  setSearchQuery('');
                  setSearchResults(null);
                }}
                containerClassName="flex-1"
                className="h-8 text-xs"
                disabled={!online || searching}
              />
              <Button
                variant="outline"
                size="sm"
                onClick={handleSearch}
                disabled={!online || searching || !searchQuery.trim()}
                className="h-8"
                data-tooltip="Search"
              >
                {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              </Button>
              {searchResults && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearchResults(null);
                    setSearchQuery('');
                  }}
                  className="h-8"
                >
                  <X className="h-3.5 w-3.5" /> Clear
                </Button>
              )}
            </div>
            {clipboard && (
              <Button variant="outline" size="sm" onClick={pasteFile} disabled={!online} className="h-8">
                <ClipboardPaste className="h-3.5 w-3.5" />
                <span className="truncate">
                  {clipboard.op === 'copy' ? 'Paste' : 'Move'}: {clipboard.entry.name}
                </span>
              </Button>
            )}
          </div>
        </div>

        {selectedCount > 0 && (
          <div className="flex animate-in-fast items-center justify-between gap-2 border-b border-primary/20 bg-primary/5 px-3 py-2">
            <div className="flex items-center gap-2 text-xs">
              <Badge variant="default" dot>
                {selectedCount} selected
              </Badge>
              <button onClick={selectAll} className="text-primary hover:underline">
                Select all
              </button>
              <button onClick={clearSelection} className="text-muted-foreground hover:underline">
                Clear
              </button>
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => {
                  sortedEntries.filter((e) => selectedSet.has(e.path) && !e.isDir).forEach((f) => downloadFile(f));
                }}
                disabled={!online}
              >
                <Download className="h-3 w-3" /> Download
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs hover:text-destructive"
                onClick={() => setModal('delete-batch')}
                disabled={!online}
              >
                <Trash2 className="h-3 w-3" /> Delete
              </Button>
            </div>
          </div>
        )}

        {loading && !error ? (
          <div className="space-y-2 p-8">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="flex animate-pulse items-center gap-3">
                <div className="h-4 w-4 rounded bg-muted" />
                <div className="h-3 flex-1 rounded bg-muted" style={{ width: `${60 + (i % 3) * 10}%` }} />
                <div className="h-3 w-16 rounded bg-muted" />
              </div>
            ))}
          </div>
        ) : sortedEntries.length === 0 ? (
          <EmptyState
            icon={FolderOpen}
            title={searchResults ? 'No results found' : 'Folder is empty'}
            description={searchResults ? 'Try a different search query' : 'Upload files or create a new folder'}
            action={{
              label: searchResults ? 'Clear search' : 'Refresh',
              onClick: searchResults
                ? () => {
                    setSearchResults(null);
                    setSearchQuery('');
                  }
                : handleRefresh,
              disabled: loading || !online,
            }}
          />
        ) : viewMode === 'list' ? (
          <div className="overflow-hidden">
            <div className="flex items-center gap-2 border-b border-hairline bg-muted/30 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              <div className="w-5" />
              <button
                className="flex-1 text-left transition-colors hover:text-primary"
                onClick={() => toggleSort('name')}
              >
                Name {sortKey === 'name' && (sortDir === 'asc' ? '↑' : '↓')}
              </button>
              <button
                className="w-20 text-right font-mono tabular-nums transition-colors hover:text-primary"
                onClick={() => toggleSort('size')}
              >
                Size {sortKey === 'size' && (sortDir === 'asc' ? '↑' : '↓')}
              </button>
              <button
                className="hidden w-28 text-right tabular-nums transition-colors hover:text-primary sm:block"
                onClick={() => toggleSort('date')}
              >
                Modified {sortKey === 'date' && (sortDir === 'asc' ? '↑' : '↓')}
              </button>
              <div className="w-8" />
            </div>
            <div className="max-h-[60vh] divide-y divide-hairline overflow-y-auto">
              {sortedEntries.map((file, i) => {
                const Icon = file.isDir ? Folder : getFileIcon(file.name);
                const isDownloading = downloading.has(file.path);
                const isSelected = selectedSet.has(file.path);
                const isImage = !file.isDir && getFileCategory(file.name) === 'image';
                const thumbFileId = thumbnailCache.get(file.path);
                return (
                  <div
                    key={`file-${i}`}
                    className={cn(
                      'group flex cursor-pointer items-center gap-2 px-3 py-2 transition-colors hover:bg-accent/30',
                      isSelected && 'bg-primary/5',
                    )}
                    onClick={() => toggleSelect(file)}
                    onDoubleClick={() => openFile(file)}
                    onContextMenu={(e) => handleContextMenu(e, file)}
                    onMouseEnter={() => !file.isDir && requestThumbnail(file)}
                  >
                    <div className="flex w-5 items-center justify-center">
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={() => toggleSelect(file)}
                        size="sm"
                        onClick={(e) => e.stopPropagation()}
                      />
                    </div>
                    <div className="flex w-5 shrink-0 items-center justify-center">
                      {isImage && thumbFileId ? (
                        <AuthImage
                          src={`/api/files/downloads/${clientId}/${thumbFileId}`}
                          alt=""
                          className="h-5 w-5 rounded object-cover"
                        />
                      ) : (
                        <Icon className={cn('h-4 w-4', file.isDir ? 'text-primary' : 'text-muted-foreground')} />
                      )}
                    </div>
                    <button
                      className="flex-1 truncate text-left text-xs transition-colors hover:text-primary"
                      onClick={(e) => {
                        e.stopPropagation();
                        openFile(file);
                      }}
                      title={file.name}
                    >
                      {file.name}
                    </button>
                    {file.hidden && (
                      <span className="shrink-0 font-mono text-[9px] text-muted-foreground/60" data-tooltip="Hidden">
                        ·
                      </span>
                    )}
                    {file.encrypted && (
                      <Badge variant="warning" className="shrink-0 text-[9px]" dot={false}>
                        <Lock className="h-2.5 w-2.5" />
                      </Badge>
                    )}
                    {isDownloading && (
                      <Badge variant="live" className="shrink-0 animate-pulse text-[9px] tabular-nums">
                        {progress[file.path] != null ? `${progress[file.path]}%` : '...'}
                      </Badge>
                    )}
                    <div className="w-20 text-right font-mono text-xs tabular-nums text-muted-foreground">
                      {file.isDir ? '' : formatBytes(file.size || 0)}
                    </div>
                    <div className="hidden w-28 text-right text-xs tabular-nums text-muted-foreground sm:block">
                      {file.lastModified ? formatDate(file.lastModified) : ''}
                    </div>
                    <div className="flex w-8 items-center justify-end">
                      <button
                        onClick={(e) => openActionsMenu(e, file)}
                        className={cn(
                          'rounded p-1 text-muted-foreground hover:bg-muted hover:text-primary',
                          contextMenu?.source === 'button' &&
                            contextMenu?.file.path === file.path &&
                            'bg-muted text-primary',
                        )}
                        data-tooltip="More actions"
                      >
                        <MoreVertical className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="grid max-h-[60vh] grid-cols-2 gap-2 overflow-y-auto p-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {sortedEntries.map((file, i) => {
              const Icon = file.isDir ? Folder : getFileIcon(file.name);
              const isSelected = selectedSet.has(file.path);
              const isImage = !file.isDir && getFileCategory(file.name) === 'image';
              const thumbFileId = thumbnailCache.get(file.path);
              const isDownloading = downloading.has(file.path);
              return (
                <div
                  key={`grid-${i}`}
                  className={cn(
                    'group relative cursor-pointer rounded-lg border p-2 transition-all',
                    isSelected
                      ? 'border-primary bg-primary/5 ring-1 ring-primary'
                      : 'border-hairline bg-card hover:border-primary/30 hover:shadow-elevation-2',
                  )}
                  onClick={() => toggleSelect(file)}
                  onDoubleClick={() => openFile(file)}
                  onContextMenu={(e) => handleContextMenu(e, file)}
                  onMouseEnter={() => !file.isDir && requestThumbnail(file)}
                >
                  <div className="absolute left-1.5 top-1.5 z-10">
                    <Checkbox
                      checked={isSelected}
                      onCheckedChange={() => toggleSelect(file)}
                      size="sm"
                      onClick={(e) => e.stopPropagation()}
                      className="opacity-0 transition-opacity group-hover:opacity-100"
                    />
                  </div>
                  <div className="absolute right-1.5 top-1.5 z-10 flex items-center gap-1">
                    {file.encrypted && <Lock className="h-3 w-3 text-warning" />}
                    <button
                      onClick={(e) => openActionsMenu(e, file)}
                      className={cn(
                        'rounded bg-card/80 p-1 text-muted-foreground hover:bg-muted hover:text-primary',
                        contextMenu?.source === 'button' &&
                          contextMenu?.file.path === file.path &&
                          'bg-muted text-primary',
                      )}
                      data-tooltip="More actions"
                    >
                      <MoreVertical className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="mb-2 flex aspect-square items-center justify-center overflow-hidden rounded bg-inset">
                    {isImage && thumbFileId ? (
                      <AuthImage
                        src={`/api/files/downloads/${clientId}/${thumbFileId}`}
                        alt={file.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Icon className={cn('h-8 w-8', file.isDir ? 'text-primary' : 'text-muted-foreground')} />
                    )}
                  </div>
                  <p className="truncate text-xs font-medium" title={file.name}>
                    {file.name}
                  </p>
                  <div className="mt-1 flex items-center justify-between">
                    <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                      {file.isDir ? 'Folder' : formatBytes(file.size || 0)}
                    </span>
                    {isDownloading && <Loader2 className="h-3 w-3 animate-spin text-primary" />}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {contextMenu && (
        <div
          role="menu"
          className="fixed z-50 w-48 rounded-md border border-hairline bg-popover py-1 text-xs shadow-elevation-3"
          style={{
            left: Math.max(8, Math.min(contextMenu.x, window.innerWidth - MENU_WIDTH - 8)),
            top: Math.max(8, Math.min(contextMenu.y, window.innerHeight - 300)),
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-muted"
            onClick={() => {
              const target = contextMenu.file;
              setContextMenu(null);
              openFile(target);
            }}
          >
            {contextMenu.file.isDir ? <FolderOpen className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
            {contextMenu.file.isDir ? 'Open' : 'Preview'}
          </button>
          {!contextMenu.file.isDir && (
            <button
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-muted"
              onClick={() => downloadFile(contextMenu.file)}
            >
              <Download className="h-3 w-3" /> Download
            </button>
          )}
          <button
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-muted"
            onClick={() => {
              setSelectedFile(contextMenu.file);
              setNewName(contextMenu.file.name);
              setModal('rename');
              setContextMenu(null);
            }}
          >
            <Pencil className="h-3 w-3" /> Rename
          </button>
          {!contextMenu.file.isDir && (
            <>
              <button
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-muted"
                onClick={() => copyFile(contextMenu.file)}
              >
                <Copy className="h-3 w-3" /> Copy
              </button>
              <button
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-muted"
                onClick={() => cutFile(contextMenu.file)}
              >
                <Scissors className="h-3 w-3" /> Cut
              </button>
            </>
          )}
          <button
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-muted"
            onClick={() => {
              setSelectedFile(contextMenu.file);
              setModal('encrypt');
              setContextMenu(null);
            }}
          >
            <Lock className="h-3 w-3" /> {contextMenu.file.isDir ? 'Encrypt Folder' : 'Encrypt'}
          </button>
          {contextMenu.file.encrypted || contextMenu.file.isDir ? (
            <button
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-muted"
              onClick={() => {
                setSelectedFile(contextMenu.file);
                setModal('decrypt');
                setContextMenu(null);
              }}
            >
              <Unlock className="h-3 w-3" /> {contextMenu.file.isDir ? 'Decrypt Folder' : 'Decrypt'}
            </button>
          ) : null}
          {!contextMenu.file.isDir && (
            <button
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-muted"
              onClick={() => readTextFile(contextMenu.file)}
            >
              <Eye className="h-3 w-3" /> View Text
            </button>
          )}
          <button
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-muted"
            onClick={() => showInfo(contextMenu.file)}
          >
            <Info className="h-3 w-3" /> Properties
          </button>
          <div className="my-1 border-t border-hairline" />
          <button
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-destructive hover:bg-destructive/10"
            onClick={() => {
              setSelectedFile(contextMenu.file);
              setModal('delete');
              setContextMenu(null);
            }}
          >
            <Trash2 className="h-3 w-3" /> Delete
          </button>
        </div>
      )}

      <Dialog open={modal === 'delete'} onOpenChange={(o) => !o && closeModal()} size="sm">
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-destructive" />
              Delete {selectedFile?.name}?
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-muted-foreground">
              {selectedFile?.isDir
                ? 'This will delete the folder and all its contents.'
                : 'This action cannot be undone.'}
            </p>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={closeModal}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={deleteFile}>
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={modal === 'delete-batch'} onOpenChange={(o) => !o && closeModal()} size="sm">
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-destructive" />
              Delete {selectedCount} item(s)?
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-muted-foreground">
              Deletes the selected files and folders for good. No undo.
            </p>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={closeModal}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={batchDelete}>
              <Trash2 className="h-3.5 w-3.5" /> Delete All
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={modal === 'rename'} onOpenChange={(o) => !o && closeModal()} size="sm">
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="h-9 font-mono"
              placeholder="New name"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') renameFile();
              }}
            />
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={closeModal}>
              Cancel
            </Button>
            <Button size="sm" onClick={renameFile} disabled={!newName}>
              Rename
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={modal === 'mkdir'} onOpenChange={(o) => !o && closeModal()} size="sm">
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New Folder</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="h-9 font-mono"
              placeholder="Folder name"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') mkdir();
              }}
            />
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={closeModal}>
              Cancel
            </Button>
            <Button size="sm" onClick={mkdir} disabled={!newName}>
              <FolderPlus className="h-3.5 w-3.5" /> Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={modal === 'encrypt' || modal === 'decrypt'} onOpenChange={(o) => !o && closeModal()} size="sm">
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {modal === 'encrypt' ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
              {modal === 'encrypt' ? 'Encrypt' : 'Decrypt'} {selectedFile?.name}
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            <div className="space-y-2">
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-9"
                placeholder="Password"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (modal === 'encrypt' ? encryptFile : decryptFile)();
                }}
              />
              <p className="text-xs text-muted-foreground">
                {modal === 'encrypt'
                  ? 'AES-256 GCM encryption. The password cannot be recovered.'
                  : 'Enter the password used to encrypt this file.'}
              </p>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={closeModal}>
              Cancel
            </Button>
            <Button size="sm" onClick={modal === 'encrypt' ? encryptFile : decryptFile} disabled={!password}>
              {modal === 'encrypt' ? 'Encrypt' : 'Decrypt'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={modal === 'info'} onOpenChange={(o) => !o && closeModal()} size="default">
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-mono">{selectedFile?.name}</DialogTitle>
          </DialogHeader>
          <DialogBody>
            {infoLoading ? (
              <div className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading...
              </div>
            ) : infoData ? (
              <div className="space-y-1 text-xs">
                {Object.entries(infoData)
                  .filter(([k]) => !['error', 'id', 'type', 'action', 'seq'].includes(k))
                  .map(([key, val]) => (
                    <div key={key} className="flex justify-between gap-4 border-b border-hairline py-1.5 last:border-0">
                      <span className="text-muted-foreground capitalize">{key}</span>
                      <span className="break-all text-right font-mono font-medium">
                        {key === 'size' || key === 'totalSpace' || key === 'freeSpace' || key === 'dirSize'
                          ? formatBytes(Number(val) || 0)
                          : key === 'lastModified'
                            ? formatDateTime(Number(val) || 0)
                            : key === 'readable' ||
                                key === 'writable' ||
                                key === 'executable' ||
                                key === 'hidden' ||
                                key === 'isDir' ||
                                key === 'isFile' ||
                                key === 'encrypted'
                              ? val
                                ? 'Yes'
                                : 'No'
                              : String(val)}
                      </span>
                    </div>
                  ))}
              </div>
            ) : (
              <div className="py-4 text-center text-sm text-muted-foreground">No info available</div>
            )}
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={closeModal}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={modal === 'preview'} onOpenChange={(o) => !o && closeModal()} size="lg">
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <TypeIcon name={selectedFile?.name || ''} image={previewIsImage} className="h-4 w-4" />
              <span className="truncate">{selectedFile?.name}</span>
              {selectedFile?.encrypted && (
                <Badge variant="warning" className="shrink-0 text-[9px]" dot={false}>
                  <Lock className="h-2.5 w-2.5" />
                </Badge>
              )}
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            {selectedFile && (
              <div className="flex flex-col items-center gap-3">
                <div className="flex max-h-[60vh] w-full items-center justify-center overflow-hidden rounded-lg bg-inset">
                  {previewIsImage ? (
                    (() => {
                      const thumbId = thumbnailCache.get(selectedFile.path);
                      if (!thumbId) return <FileImage className="h-12 w-12 text-muted-foreground/40" />;
                      return (
                        <AuthImage
                          src={`/api/files/downloads/${clientId}/${thumbId}`}
                          alt={selectedFile.name}
                          className="max-h-[60vh] max-w-full object-contain"
                        />
                      );
                    })()
                  ) : (
                    <TypeIcon name={selectedFile.name} image={previewIsImage} className="h-12 w-12 text-muted-foreground/40" />
                  )}
                </div>
                <div className="flex items-center gap-2 font-mono text-xs tabular-nums text-muted-foreground">
                  <span>{formatBytes(selectedFile.size || 0)}</span>
                  {selectedFile.lastModified && <span>· {formatDateTime(selectedFile.lastModified)}</span>}
                </div>
              </div>
            )}
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => selectedFile && downloadFile(selectedFile)}>
              <Download className="h-3.5 w-3.5" /> Download
            </Button>
            <Button variant="outline" size="sm" onClick={closeModal}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={modal === 'text'} onOpenChange={(o) => !o && closeModal()} size="lg">
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-4 w-4" />
              <span className="truncate font-mono">{selectedFile?.name}</span>
              {textPreview?.truncated && (
                <Badge variant="warning" className="text-[9px]">
                  Truncated
                </Badge>
              )}
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            {textLoading ? (
              <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Reading file...
              </div>
            ) : textPreview ? (
              <div className="space-y-3">
                <pre className="max-h-[55vh] overflow-auto whitespace-pre-wrap break-all rounded-lg border border-hairline bg-inset p-3 font-mono text-xs">
                  {textPreview.content}
                </pre>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-mono text-xs tabular-nums text-muted-foreground">
                    <span>{formatBytes(textPreview.size)}</span>
                    {textPreview.truncated && <span>· showing first {formatBytes(textPreview.read)}</span>}
                  </div>
                  <div className="flex gap-2">
                    {selectedFile && (
                      <Button variant="outline" size="sm" onClick={() => downloadFile(selectedFile)}>
                        <Download className="h-3.5 w-3.5" /> Download
                      </Button>
                    )}
                    <Button variant="outline" size="sm" onClick={closeModal}>
                      Close
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-8 text-center text-sm text-muted-foreground">Failed to read file</div>
            )}
          </DialogBody>
        </DialogContent>
      </Dialog>
    </div>
  );
}
