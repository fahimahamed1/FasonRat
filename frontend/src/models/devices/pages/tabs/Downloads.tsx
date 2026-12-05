import * as React from 'react';
import { useState, useMemo, memo } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useDeviceSnapshot, useDeviceCommand } from '@/models/devices/hooks';
import type { DeviceOutletContext, ClientFile } from '@/shared/types';
import {
  DevicePageHeader,
  EmptyState,
  ErrorAlert,
  LoadingSkeleton,
  SectionCard,
} from '@/models/devices/components/shared';
import { DataActionsMenu } from '@/models/devices/components/DataActionsMenu';
import { buildFileActions } from '@/models/devices/components/data-actions';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { SearchInput } from '@/components/ui/search-input';
import { Download, HardDrive, ChevronUp, ChevronDown } from 'lucide-react';
import {
  formatBytes,
  formatDate,
  cn,
  getFileIcon,
  getFileCategory,
  FILE_ICON_COLORS,
  getErrorMessage,
} from '@/shared/utils';
import { downloadAuthFile } from '@/components/AuthMedia';

type SortKey = 'name' | 'size' | 'date';
type SortDir = 'asc' | 'desc';

function SortIcon({ col, sortKey, sortDir }: { col: SortKey; sortKey: SortKey; sortDir: SortDir }) {
  if (sortKey !== col) return null;
  return sortDir === 'asc' ? (
    <ChevronUp className="ml-1 inline h-3 w-3" aria-hidden="true" />
  ) : (
    <ChevronDown className="ml-1 inline h-3 w-3" aria-hidden="true" />
  );
}

export default function DownloadsPage() {
  const { clientId } = useOutletContext<DeviceOutletContext>();

  const {
    data: downloads,
    loading,
    error,
    refresh,
    clearData,
  } = useDeviceSnapshot<ClientFile[]>({
    clientId,
    page: 'downloads',
    extractData: (d) => (Array.isArray(d.list) ? d.list : []),
    defaultValue: [],
  });
  const { commandStatus, commandSummary } = useDeviceCommand(clientId);

  const [exporting, setExporting] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const [downloadingIds, setDownloadingIds] = useState<Set<number>>(new Set());
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('date');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  const fileActions = buildFileActions({
    files: downloads.map((f) => {
      const segment =
        f.fileType === 'upload'
          ? 'uploads'
          : f.fileType === 'photo'
            ? 'photos'
            : f.fileType === 'video'
              ? 'videos'
              : f.fileType === 'recording'
                ? 'recordings'
                : 'downloads';
      return { url: `/api/files/${segment}/${clientId}/${f.id}`, name: f.originalName };
    }),
    metadata: downloads,
    exportPrefix: 'downloads',
    onClear: clearData,
    onExportStart: () => setExporting(true),
    onExportEnd: () => setExporting(false),
  });

  const totalSize = downloads.reduce((sum, f) => sum + (f.fileSize || 0), 0);
  const uploadCount = downloads.filter((f) => f.fileType === 'upload').length;
  const downloadCount = downloads.length - uploadCount;

  const filteredSorted = useMemo(() => {
    let list = downloads;
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter((f) => f.originalName.toLowerCase().includes(q));
    }
    const copy = [...list];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'name') cmp = a.originalName.localeCompare(b.originalName);
      else if (sortKey === 'size') cmp = (a.fileSize || 0) - (b.fileSize || 0);
      else if (sortKey === 'date') cmp = new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [downloads, search, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const handleDownload = async (file: ClientFile) => {
    if (downloadingIds.has(file.id)) return;
    setDownloadError(null);
    setDownloadingIds((prev) => new Set(prev).add(file.id));
    try {
      const segment =
        file.fileType === 'upload'
          ? 'uploads'
          : file.fileType === 'photo'
            ? 'photos'
            : file.fileType === 'video'
              ? 'videos'
              : file.fileType === 'recording'
                ? 'recordings'
                : 'downloads';
      const ok = await downloadAuthFile(`/api/files/${segment}/${clientId}/${file.id}`, file.originalName);
      if (!ok) {
        setDownloadError(`Failed to download "${file.originalName}".`);
      }
    } catch (err: unknown) {
      setDownloadError(`Failed to download "${file.originalName}": ${getErrorMessage(err, 'unknown error')}`);
    } finally {
      setDownloadingIds((prev) => {
        const n = new Set(prev);
        n.delete(file.id);
        return n;
      });
    }
  };

  return (
    <div className="space-y-5">
      <DevicePageHeader
        title="Downloads"
        subtitle={`${downloads.length} files · ${formatBytes(totalSize)}${uploadCount > 0 ? ` · ${uploadCount} uploads · ${downloadCount} downloads` : ''}`}
        moreActions={
          <DataActionsMenu actions={fileActions} disabled={loading} loadingLabel={exporting ? 'Export ZIP' : null} />
        }
        refresh={refresh}
        loading={loading}
        commandStatus={commandStatus}
        commandSummary={commandSummary}
      />

      {(error || downloadError) && (
        <ErrorAlert
          message={downloadError || error!}
          onRetry={() => {
            setDownloadError(null);
            refresh();
          }}
        />
      )}

      {loading && !error ? (
        <LoadingSkeleton rows={5} />
      ) : downloads.length === 0 ? (
        <EmptyState
          icon={Download}
          title="No downloaded files"
          description="Files downloaded from the device will appear here"
        />
      ) : (
        <>
          {}
          {downloads.length > 5 && (
            <SearchInput
              placeholder="Search by file name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onClear={() => setSearch('')}
              containerClassName="max-w-sm"
              className="h-8 text-xs"
            />
          )}
          <SectionCard title="All Files" icon={HardDrive}>
            <Card variant="inset" className="hidden overflow-hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    {}
                    <TableHead>
                      <button
                        type="button"
                        onClick={() => toggleSort('name')}
                        className="inline-flex items-center font-semibold uppercase tracking-wider text-[11px] hover:text-foreground transition-colors"
                        aria-label="Sort by name"
                      >
                        Name <SortIcon col="name" sortKey={sortKey} sortDir={sortDir} />
                      </button>
                    </TableHead>
                    <TableHead>
                      <button
                        type="button"
                        onClick={() => toggleSort('size')}
                        className="inline-flex items-center font-semibold uppercase tracking-wider text-[11px] hover:text-foreground transition-colors"
                        aria-label="Sort by size"
                      >
                        Size <SortIcon col="size" sortKey={sortKey} sortDir={sortDir} />
                      </button>
                    </TableHead>
                    <TableHead className="hidden sm:table-cell">
                      <button
                        type="button"
                        onClick={() => toggleSort('date')}
                        className="inline-flex items-center font-semibold uppercase tracking-wider text-[11px] hover:text-foreground transition-colors"
                        aria-label="Sort by date"
                      >
                        Date <SortIcon col="date" sortKey={sortKey} sortDir={sortDir} />
                      </button>
                    </TableHead>
                    <TableHead className="w-[60px]">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredSorted.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center text-xs text-muted-foreground py-8">
                        No files match "{search}".
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredSorted.map((file) => (
                      <DownloadDesktopRow
                        key={`dl-${file.id}`}
                        file={file}
                        onDownload={handleDownload}
                        downloading={downloadingIds.has(file.id)}
                      />
                    ))
                  )}
                </TableBody>
              </Table>
            </Card>

            <div className="space-y-1.5 stagger md:hidden">
              {filteredSorted.length === 0 ? (
                <div className="text-center text-xs text-muted-foreground py-8">No files match "{search}".</div>
              ) : (
                filteredSorted.map((file) => (
                  <DownloadMobileRow
                    key={`dl-m-${file.id}`}
                    file={file}
                    onDownload={handleDownload}
                    downloading={downloadingIds.has(file.id)}
                  />
                ))
              )}
            </div>
          </SectionCard>
        </>
      )}
    </div>
  );
}

interface DownloadRowProps {
  file: ClientFile;
  onDownload: (file: ClientFile) => void;
  downloading: boolean;
}

export const DownloadDesktopRow = memo(function DownloadDesktopRow({
  file,
  onDownload,
  downloading,
}: DownloadRowProps) {
  const category = getFileCategory(file.originalName);
  const Icon = getFileIcon(file.originalName);
  return (
    <TableRow>
      <TableCell>
        <div className="flex items-center gap-2">
          {React.createElement(Icon, {
            className: cn('h-4 w-4 shrink-0', FILE_ICON_COLORS[category]),
            'aria-hidden': true,
          })}
          <span className="max-w-[240px] truncate font-mono text-xs">{file.originalName}</span>
          {file.fileType === 'upload' && (
            <Badge variant="secondary" className="text-[9px]" dot>
              Upload
            </Badge>
          )}
        </div>
      </TableCell>
      <TableCell className="font-mono text-xs tabular-nums text-muted-foreground">
        {formatBytes(file.fileSize)}
      </TableCell>
      <TableCell className="hidden whitespace-nowrap font-mono text-xs tabular-nums text-muted-foreground sm:table-cell">
        {file.createdAt ? formatDate(file.createdAt) : ''}
      </TableCell>
      <TableCell>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Download ${file.originalName}`}
          onClick={() => onDownload(file)}
          data-tooltip="Download"
          disabled={downloading}
          loading={downloading}
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </TableCell>
    </TableRow>
  );
});

export const DownloadMobileRow = memo(function DownloadMobileRow({ file, onDownload, downloading }: DownloadRowProps) {
  const category = getFileCategory(file.originalName);
  const Icon = getFileIcon(file.originalName);
  return (
    <Card
      variant="default"
      className="p-3 transition-all duration-150 hover:border-primary/30 hover:shadow-elevation-1"
    >
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10" aria-hidden="true">
          {React.createElement(Icon, { className: cn('h-4 w-4', FILE_ICON_COLORS[category]) })}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-mono text-sm font-medium">{file.originalName}</p>
          <div className="mt-0.5 flex items-center gap-2">
            <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
              {formatBytes(file.fileSize)}
            </span>
            {file.createdAt && (
              <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                {formatDate(file.createdAt)}
              </span>
            )}
            {file.fileType === 'upload' && (
              <Badge variant="secondary" className="text-[9px]" dot>
                Upload
              </Badge>
            )}
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Download ${file.originalName}`}
          onClick={() => onDownload(file)}
          data-tooltip="Download"
          disabled={downloading}
          loading={downloading}
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>
    </Card>
  );
});
