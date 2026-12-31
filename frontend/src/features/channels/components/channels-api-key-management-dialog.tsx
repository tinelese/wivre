'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconAlertTriangle,
  IconCopy,
  IconEye,
  IconEyeOff,
  IconKey,
  IconLoader2,
  IconPencil,
  IconPlayerPlay,
  IconRefresh,
  IconTrash,
  IconUpload,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { copyTextToClipboard } from '@/lib/clipboard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { usePermissions } from '@/hooks/usePermissions';
import { channelKeys, hasEnabledCredential, isAccountChannel, keyDestination, maskChannelKey, planChannelKeys, sameKeySource, type KeyDestination } from '../data/channel-key-edits';
import { useChannels } from '../context/channels-context';
import {
  useChannelDisabledAPIKeys,
  useDisableChannelAPIKey,
  useEnableChannelAPIKey,
  useTestChannelAPIKey,
  useUpdateChannel,
} from '../data/channels';
import type { Channel, ChannelCredentials, TestAPIKeyResult } from '../data/schema';
import { getVertexServiceAccountIdentity, maskVertexCredentialRef, toVertexServiceAccountInputs } from '../data/vertex-service-account';

interface ChannelsAPIKeyManagementDialogProps {
  open: boolean;
  currentRow: Channel;
  onOpenChange: (open: boolean) => void;
}

/**
 * 统一密钥管理弹窗：
 * - 始终可从行操作菜单进入（无论 1 个还是多个 key）
 * - 批量导入（多行文本，一行一个）
 * - 单个/批量：测试、复制、禁用/启用、删除
 * - 密钥状态（正常 / 已禁用 / 测试中 / 测试结果）实时动态更新
 */
export function ChannelsAPIKeyManagementDialog({ open, currentRow, onOpenChange }: ChannelsAPIKeyManagementDialogProps) {
  const { t } = useTranslation();
  const { setOpen } = useChannels();
  const { channelPermissions } = usePermissions();
  const [source, setSource] = useState<KeyDestination>();
  const [revealed, setRevealed] = useState<number | null>(null);
  const [bulkImportText, setBulkImportText] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [testingKey, setTestingKey] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, TestAPIKeyResult>>({});
  const [confirmDisableKey, setConfirmDisableKey] = useState<string | null>(null);
  const [confirmKeepDisabledKey, setConfirmKeepDisabledKey] = useState<string | null>(null);
  const [confirmEnableKey, setConfirmEnableKey] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [confirmDeleteSelected, setConfirmDeleteSelected] = useState(false);
  // 本弹窗独立的 key 列表：基于 currentRow 快照初始化，导入/删除后本地更新，
  // 避免依赖不会随 query 刷新而更新的 currentRow 快照。
  const [localKeys, setLocalKeys] = useState<string[]>([]);
  // Vertex 密钥是项目绑定的三元组：列表里展示 apiKey，但每次提交都必须把绑定原样带回，
  // 否则后端整体替换 credentials 时会丢掉 projectID/region。
  const [vertexBindings, setVertexBindings] = useState<NonNullable<ChannelCredentials['vertexApiKeys']>>([]);
  // Service account rows keep their server-issued credentialRef: it is the identity the
  // disable/enable/test mutations and the disabled-key list use, and it never leaks the
  // JSON body. Removal rewrites the list without the removed row.
  const [serviceAccounts, setServiceAccounts] = useState<NonNullable<ChannelCredentials['vertexServiceAccounts']>>([]);
  const [confirmDeleteServiceAccount, setConfirmDeleteServiceAccount] = useState<string | null>(null);
  const session = useRef(0);

  const testSingleKey = useTestChannelAPIKey();
  const disableAPIKey = useDisableChannelAPIKey();
  const enableAPIKey = useEnableChannelAPIKey();
  const validKeys = useMemo(() => localKeys.filter((key) => key.trim().length > 0), [localKeys]);
  const updateChannel = useUpdateChannel({
    verifyKeySource: (latest, input) => {
      if (!sameKeySource(latest, source, validKeys, vertexBindings, serviceAccounts)) return false;
      const disabled = new Set((latest.disabledAPIKeys ?? []).map(({ key }) => key));
      const keys = [...(input.credentials?.apiKeys ?? []), ...(input.credentials?.vertexApiKeys ?? []).map((item) => item.apiKey)];
      const accounts = serviceAccounts.filter((account) => input.credentials?.vertexServiceAccounts?.some(
        (item) => item.jsonData === account.jsonData && item.projectID === account.projectID && item.region === account.region
      ));
      return hasEnabledCredential(keys, disabled, accounts);
    },
  });
  // 服务端实时禁用的 key 集合（所有 disable/enable mutation 都会 invalidate 此 query）
  const canManage = !!currentRow?.credentials && !isAccountChannel(currentRow) && currentRow.type !== 'anthropic_gcp';
  const { data: currentDisabledKeys, isLoading: disabledLoading, isFetching, isError, refetch } = useChannelDisabledAPIKeys(currentRow?.id || '', {
    enabled: open && channelPermissions.canWrite && canManage,
  });
  const disabledKeys = currentDisabledKeys ?? currentRow?.disabledAPIKeys ?? [];
  const disabledKeySet = useMemo(() => new Set(disabledKeys.map((item) => item.key)), [disabledKeys]);

  // 本弹窗内测试后得到的"已禁用"结果（测试接口会动态反馈真实状态）
  const effectivelyDisabledSet = useMemo(() => {
    const set = new Set(disabledKeySet);
    Object.entries(testResults).forEach(([key, result]) => {
      if (result.disabled) {
        set.add(key);
      }
    });
    return set;
  }, [disabledKeySet, testResults]);

  // 当前可用的 key 数量（未被禁用的），与编辑弹窗的 mustKeepOneEnabled 保护一致
  const enabledKeysCount = useMemo(
    () => validKeys.filter((key) => !effectivelyDisabledSet.has(key)).length,
    [validKeys, effectivelyDisabledSet]
  );
  const isVertexChannel = currentRow?.type === 'gemini_vertex';
  const enabledServiceAccountCount = serviceAccounts.filter(
    (account) => !!account.credentialRef && !effectivelyDisabledSet.has(account.credentialRef)
  ).length;
  // Disabling is blocked when it would leave the channel with no enabled credential of
  // either type, which is the same rule the backend applies to the combined refs.
  const enabledCredentialCount = enabledKeysCount + enabledServiceAccountCount;
  const isLastKey = validKeys.length + serviceAccounts.length <= 1;
  const canDeleteSelected = selectedKeys.size > 0 && hasEnabledCredential(
    validKeys.filter((key) => !selectedKeys.has(key)), effectivelyDisabledSet, serviceAccounts
  );

  const saving = disableAPIKey.isPending || enableAPIKey.isPending || updateChannel.isPending;
  const isPending = testingKey !== null || saving || disabledLoading || isFetching || isError;

  useEffect(() => {
    setRevealed(null);
    if (!open || !channelPermissions.canWrite || !currentRow || !canManage) {
      setBulkImportText('');
      setLocalKeys([]);
      setServiceAccounts([]);
      setVertexBindings([]);
      setSelectedKeys(new Set());
      setTestResults({});
      setSource(undefined);
    } else {
      setSource(keyDestination(currentRow));
      setBulkImportText('');
      // Vertex 渠道的三元组密钥存在 vertexApiKeys,平铺密钥存在 apiKeys;
      // 普通渠道只用平铺 apiKeys。初始化时两个来源都读,避免批量导入时
      // 只读绑定 key 导致平铺 key 从列表消失。
      const flatKeys = channelKeys(currentRow);
      const boundKeys = (currentRow?.credentials?.vertexApiKeys ?? []).map((binding) => binding.apiKey);
      setLocalKeys([...flatKeys, ...boundKeys]);
      setVertexBindings(currentRow?.credentials?.vertexApiKeys ?? []);
      setServiceAccounts(currentRow?.credentials?.vertexServiceAccounts ?? []);
      setConfirmDeleteServiceAccount(null);
      setSelectedKeys(new Set());
      setTestingKey(null);
      setTestResults({});
      setConfirmDisableKey(null);
      setConfirmKeepDisabledKey(null);
      setConfirmEnableKey(null);
      setConfirmDeleteKey(null);
      setConfirmDeleteSelected(false);
    }
    return () => { session.current++; };
  }, [open, currentRow, channelPermissions.canWrite, canManage]);

  if (!currentRow || !channelPermissions.canWrite) {
    return null;
  }

  if (!canManage) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('channels.dialogs.keyManagement.title')}</DialogTitle>
            <DialogDescription>{t('channels.editor.accountKeysUnavailable')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant='outline' onClick={() => onOpenChange(false)}>{t('common.buttons.close')}</Button>
            <Button onClick={() => setOpen('edit')}>{t('channels.dialogs.keyManagement.serviceAccountManage')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  if (!open || source?.id !== currentRow.id) return null;

  // Vertex 密钥只能作为三元组提交：平铺进 apiKeys 会变成没有项目绑定的密钥，
  // 所以列表里的 Vertex 密钥要从 apiKeys 里排除，绑定则按存活的 key 过滤后原样带回。
  const buildCredentials = (keys: string[], accounts = serviceAccounts) => {
    if (!isVertexChannel) {
      return { apiKeys: keys };
    }
    const boundKeys = new Set(vertexBindings.map((binding) => binding.apiKey));
    const keptKeys = new Set(keys);
    return {
      apiKeys: keys.filter((key) => !boundKeys.has(key)),
      vertexApiKeys: vertexBindings.filter((binding) => keptKeys.has(binding.apiKey)),
      // Both Vertex lists are replaced wholesale on save, so the untouched list has to
      // be echoed back; credentialRef stays server-owned and is never submitted.
      vertexServiceAccounts: toVertexServiceAccountInputs(accounts),
    };
  };

  const handleClose = () => {
    if (saving) return;
    session.current++;
    setRevealed(null);
    setOpen(null);
    onOpenChange(false);
    setBulkImportText('');
    setSelectedKeys(new Set());
    setTestingKey(null);
    setTestResults({});
    setConfirmDisableKey(null);
    setConfirmKeepDisabledKey(null);
    setConfirmEnableKey(null);
    setConfirmDeleteKey(null);
    setConfirmDeleteSelected(false);
  };

  /** 批量导入：多行文本，一行一个 key，去重、去空白，追加到渠道密钥列表 */
  const handleBulkImport = async () => {
    if (isVertexChannel || isPending) {
      return;
    }

    const plan = planChannelKeys(validKeys, bulkImportText.split('\n'));
    if (plan.invalid) {
      toast.error(t('channels.editor.invalidKey'));
      return;
    }
    if (!plan.added.length) {
      toast.info(t('channels.editor.skippedKeys', { count: plan.skipped }));
      return;
    }
    try {
      await updateChannel.mutateAsync({
        id: currentRow.id,
        input: { credentials: buildCredentials(plan.keys) },
      });
      setLocalKeys(plan.keys);
      setRevealed(null);
      setBulkImportText('');
    } catch {
      // Keep the pasted lines for review after an error.
    }
  };

  // A single versioned update removes enabled and disabled keys together.
  // The server prunes their disabled records inside the same transaction.
  const deleteKeys = async (keysToDelete: string[]) => {
    const removed = new Set(keysToDelete);
    const remainingKeys = validKeys.filter((key) => !removed.has(key));
    if (!removed.size || !hasEnabledCredential(remainingKeys, effectivelyDisabledSet, serviceAccounts)) {
      toast.error(t('channels.dialogs.fields.apiKey.mustKeepOneEnabled'));
      return;
    }
    await updateChannel.mutateAsync({
      id: currentRow.id,
      input: { credentials: buildCredentials(remainingKeys) },
    });
    setRevealed(null);
    setLocalKeys(remainingKeys);
    setVertexBindings((prev) => prev.filter((binding) => !removed.has(binding.apiKey)));
    setSelectedKeys((prev) => new Set([...prev].filter((key) => !removed.has(key))));
    setTestResults((previous) => {
      const next = { ...previous };
      for (const key of removed) delete next[key];
      return next;
    });
  };

  const handleDeleteSingle = async (key: string) => {
    try {
      await deleteKeys([key]);
      setConfirmDeleteKey(null);
    } catch {
      // handled by hooks
    }
  };

  const handleDeleteSelected = async () => {
    if (!canDeleteSelected) {
      return;
    }
    try {
      await deleteKeys(Array.from(selectedKeys));
      setConfirmDeleteSelected(false);
      setSelectedKeys(new Set());
    } catch {
      // handled by hooks
    }
  };

  // A late response must never restore a result or start another test
  // after the operator closes this session and opens a different one.
  const testKeys = async (keys: string[]) => {
    if (isPending || !keys.length) return;
    const current = session.current;
    setRevealed(null);
    for (const key of keys) {
      if (current !== session.current) return;
      setTestingKey(key);
      let result: TestAPIKeyResult;
      try {
        result = await testSingleKey.mutateAsync({
          channelID: currentRow.id,
          key,
          modelID: currentRow.defaultTestModel || undefined,
        });
      } catch {
        result = { keyPrefix: maskChannelKey(key), success: false, latency: 0, error: t('channels.dialogs.testAPIKeys.requestFailed'), disabled: false };
      }
      if (current !== session.current) return;
      setTestResults((prev) => ({ ...prev, [key]: result }));
    }
    setTestingKey(null);
  };

  const handleTestSingle = (key: string) => testKeys([key]);
  const handleTestSelected = () => testKeys(validKeys.filter((key) => selectedKeys.has(key)));

  const handleToggleDisable = async (key: string) => {
    try {
      await disableAPIKey.mutateAsync({ channelID: currentRow.id, key });
      setConfirmDisableKey(null);
      setConfirmKeepDisabledKey(null);
    } catch {
      // handled by hooks
    }
  };

  const handleToggleEnable = async (key: string) => {
    try {
      await enableAPIKey.mutateAsync({ channelID: currentRow.id, key });
      setTestResults((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setConfirmEnableKey(null);
    } catch {
      // handled by hooks
    }
  };

  /** Removes one service account row; disabled records for its ref are pruned server-side. */
  const handleDeleteServiceAccount = async (credentialRef: string) => {
    const remaining = serviceAccounts.filter((account) => account.credentialRef !== credentialRef);
    if (!hasEnabledCredential(validKeys, effectivelyDisabledSet, remaining)) {
      toast.error(t('channels.dialogs.fields.apiKey.mustKeepOneEnabled'));
      return;
    }
    try {
      await updateChannel.mutateAsync({
        id: currentRow.id,
        input: { credentials: buildCredentials(validKeys, remaining) },
      });
      setServiceAccounts(remaining);
      setConfirmDeleteServiceAccount(null);
    } catch {
      // handled by hook
    }
  };

  const handleSelectAll = () => {
    if (selectedKeys.size === validKeys.length) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(validKeys));
    }
  };

  const isAllSelected = validKeys.length > 0 && selectedKeys.size === validKeys.length;
  const isSomeSelected = selectedKeys.size > 0 && selectedKeys.size < validKeys.length;

  const getKeyResult = (key: string): TestAPIKeyResult | undefined => testResults[key];
  const isKeyDisabled = (key: string) => effectivelyDisabledSet.has(key);
  const displayError = (error: string) => validKeys.reduce(
    (message, value) => message.replaceAll(value, maskChannelKey(value)), error
  );

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) handleClose(); }}>
      <DialogContent className='flex max-h-[90vh] flex-col overflow-hidden sm:max-w-4xl'>
        <DialogHeader>
          <DialogTitle className='flex items-center gap-2'>
            <IconKey className='h-5 w-5' />
            {t('channels.dialogs.keyManagement.title')}
          </DialogTitle>
          <DialogDescription>{t('channels.dialogs.keyManagement.description', { name: currentRow.name })}</DialogDescription>
        </DialogHeader>

        <div className='min-h-0 flex-1 space-y-4 overflow-y-auto'>
          {isError && (
            <div role='alert' className='flex flex-wrap items-center gap-2 text-sm'>
              {t('channels.editor.keyStatusFailed')}
              <Button type='button' variant='outline' onClick={() => void refetch()}>{t('channels.editor.reload')}</Button>
            </div>
          )}
          {/* 批量导入区 */}
          {!isVertexChannel && (
            <div className='rounded-md border bg-muted/40 p-3'>
              <div className='flex flex-wrap items-center justify-between gap-2'>
                <div className='flex items-center gap-2 text-sm font-medium'>
                  <IconUpload className='h-4 w-4' />
                  {t('channels.dialogs.keyManagement.importTitle')}
                </div>
                <span className='text-muted-foreground text-xs'>{t('channels.dialogs.keyManagement.importHint')}</span>
              </div>
              <div className='mt-2 flex items-start gap-2'>
                <Textarea
                  value={bulkImportText}
                  onChange={(e) => setBulkImportText(e.target.value)}
                  placeholder={t('channels.dialogs.keyManagement.importPlaceholder')}
                  className='min-h-[64px] flex-1 font-mono text-xs'
                  disabled={isPending}
                  aria-label={t('channels.dialogs.keyManagement.importTitle')}
                  autoComplete='off'
                  spellCheck={false}
                  data-bwignore='true'
                  data-1p-ignore='true'
                  data-lpignore='true'
                  data-form-type='other'
                />
                <Button onClick={handleBulkImport} disabled={isPending || bulkImportText.trim().length === 0}>
                  {updateChannel.isPending ? <IconLoader2 className='mr-2 h-4 w-4 animate-spin' /> : <IconUpload className='mr-2 h-4 w-4' />}
                  {t('channels.dialogs.keyManagement.importButton')}
                </Button>
              </div>
            </div>
          )}

          {/* 表格 */}
          <div className='flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border'>
            {/* 批量操作头 */}
            <div className='flex flex-wrap items-center justify-between gap-4 rounded-t-lg border-b bg-muted/40 px-4 py-2'>
              <div className='flex items-center gap-2'>
                <Checkbox
                  checked={isAllSelected || (isSomeSelected && 'indeterminate')}
                  onCheckedChange={handleSelectAll}
                  aria-label={t('common.columns.selectAll')}
                />
                <span className='text-muted-foreground text-sm'>
                  {selectedKeys.size > 0
                    ? t('channels.dialogs.keyManagement.selectedCount', { count: selectedKeys.size })
                    : t('channels.dialogs.keyManagement.totalCount', { count: validKeys.length })}
                </span>
              </div>
              <div className='flex flex-wrap items-center gap-1.5'>
                <Button size='sm' variant='outline' onClick={handleTestSelected} disabled={isPending || selectedKeys.size === 0}>
                  <IconPlayerPlay className='mr-1 h-3.5 w-3.5' />
                  {t('channels.dialogs.keyManagement.testSelected', { count: selectedKeys.size })}
                </Button>
                <Popover open={confirmDeleteSelected} onOpenChange={setConfirmDeleteSelected}>
                  <PopoverTrigger asChild>
                    <Button
                      size='sm'
                      variant='outline'
                      className='text-destructive'
                      disabled={isPending || !canDeleteSelected}
                    >
                      <IconTrash className='mr-1 h-3.5 w-3.5' />
                      {t('channels.dialogs.keyManagement.deleteSelected', { count: selectedKeys.size })}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className='w-80 max-w-[calc(100vw-2rem)]'>
                    <div className='flex flex-col gap-3'>
                      <p className='text-sm'>
                        {t('channels.dialogs.keyManagement.confirmDeleteSelected', { count: selectedKeys.size })}
                      </p>
                      <div className='flex justify-end gap-2'>
                        <Button size='sm' variant='outline' onClick={() => setConfirmDeleteSelected(false)}>
                          {t('common.buttons.cancel')}
                        </Button>
                        <Button size='sm' variant='destructive' onClick={handleDeleteSelected} disabled={isPending}>
                          {t('common.buttons.confirm')}
                        </Button>
                      </div>
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            </div>

            <div className='min-h-0 flex-1 overflow-y-auto'>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className='w-12'></TableHead>
                    <TableHead>{t('channels.dialogs.keyManagement.keyColumn')}</TableHead>
                    <TableHead className='w-40'>{t('channels.dialogs.keyManagement.statusColumn')}</TableHead>
                    <TableHead className='w-28'>{t('channels.dialogs.keyManagement.latencyColumn')}</TableHead>
                    <TableHead className='w-36'>{t('channels.dialogs.keyManagement.actionsColumn')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {disabledLoading && validKeys.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className='h-24 text-center'>
                        <IconLoader2 className='text-muted-foreground mx-auto h-5 w-5 animate-spin' />
                      </TableCell>
                    </TableRow>
                  ) : validKeys.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className='h-32 text-center text-sm text-muted-foreground'>
                        {t('channels.dialogs.keyManagement.noKeys')}
                      </TableCell>
                    </TableRow>
                  ) : (
                    validKeys.map((key, index) => {
                      const isTesting = testingKey === key;
                      const isDisabled = isKeyDisabled(key);
                      const disabledKey = disabledKeys.find((item) => item.key === key);
                      const isQuotaDisabled = disabledKey?.quotaDisabled === true;
                      const result = getKeyResult(key);
                      const handleCopy = async () => {
                        try {
                          await copyTextToClipboard(key);
                          toast.success(t('channels.dialogs.keyManagement.copySuccess'));
                        } catch {
                          toast.error(t('common.errors.copyFailed'));
                        }
                      };
                      return (
                        <TableRow key={index}>
                          <TableCell>
                            <Checkbox
                              checked={selectedKeys.has(key)}
                              onCheckedChange={(checked) => {
                                setSelectedKeys((prev) => {
                                  const next = new Set(prev);
                                  if (checked) {
                                    next.add(key);
                                  } else {
                                    next.delete(key);
                                  }
                                  return next;
                                });
                              }}
                            />
                          </TableCell>
                          <TableCell className='font-medium'>
                            <div className='flex items-center gap-2'>
                              {isTesting && <IconLoader2 className='h-3 w-3 animate-spin text-muted-foreground' />}
                              <code className='bg-muted rounded px-2 py-0.5 font-mono text-sm'>{maskChannelKey(key)}</code>
                              <Button size='sm' variant='ghost' className='h-8 w-8 p-0'
                                aria-pressed={revealed === index}
                                aria-label={t(revealed === index ? 'channels.editor.hide' : 'channels.editor.showSaved') + ' ' + (index + 1)}
                                onClick={() => setRevealed(revealed === index ? null : index)}>
                                {revealed === index ? <IconEyeOff aria-hidden /> : <IconEye aria-hidden />}
                              </Button>
                            </div>
                            {revealed === index && (
                              <code className='mt-1 block max-w-72 text-xs break-all whitespace-normal select-all' data-testid='channel-saved-key'>{key}</code>
                            )}
                            {isQuotaDisabled && (
                              <div className='mt-1 text-xs text-muted-foreground'>
                                {t('channels.dialogs.keyManagement.quotaDisabled')}
                              </div>
                            )}
                            {result?.error && (
                              <div className='mt-1 flex items-start gap-1 text-xs text-destructive'>
                                <IconAlertTriangle className='mt-0.5 h-3 w-3 shrink-0' />
                                <span className='whitespace-normal break-all'>{displayError(result.error)}</span>
                              </div>
                            )}
                          </TableCell>
                          <TableCell>
                            {isDisabled ? (
                              <Badge variant='secondary'>{t('channels.dialogs.keyManagement.disabled')}</Badge>
                            ) : result ? (
                              result.success ? (
                                <Badge variant='default' className='border-green-200 bg-green-100 text-green-800'>
                                  {t('channels.dialogs.keyManagement.success')}
                                </Badge>
                              ) : (
                                <Badge variant='destructive'>{t('channels.dialogs.keyManagement.failed')}</Badge>
                              )
                            ) : (
                              <span className='text-muted-foreground'>-</span>
                            )}
                          </TableCell>
                          <TableCell>{result && result.latency > 0 ? `${result.latency.toFixed(2)}s` : '-'}</TableCell>
                          <TableCell>
                            <div className='flex items-center gap-0.5'>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button size='sm' variant='ghost' className='h-7 w-7 p-0' onClick={() => handleTestSingle(key)} disabled={isPending} aria-label={t('channels.dialogs.keyManagement.test')}>
                                    <IconPlayerPlay className='h-4 w-4' />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>{t('channels.dialogs.keyManagement.test')}</TooltipContent>
                              </Tooltip>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button size='sm' variant='ghost' className='h-7 w-7 p-0' onClick={handleCopy} aria-label={t('channels.dialogs.keyManagement.copy')}>
                                    <IconCopy className='h-4 w-4' />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>{t('channels.dialogs.keyManagement.copy')}</TooltipContent>
                              </Tooltip>

                              {isDisabled ? (
                                <>
                                  <Popover open={confirmEnableKey === key} onOpenChange={(o) => setConfirmEnableKey(o ? key : null)}>
                                    <PopoverTrigger asChild>
                                      <Button size='sm' variant='ghost' className='h-7 w-7 p-0' aria-label={t('channels.dialogs.keyManagement.enable')} disabled={isPending}>
                                        <IconRefresh className='h-4 w-4' />
                                      </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className='w-64'>
                                      <div className='flex flex-col gap-3'>
                                        <p className='text-sm'>{t('channels.dialogs.keyManagement.confirmEnable')}</p>
                                        <div className='flex justify-end gap-2'>
                                          <Button size='sm' variant='outline' onClick={() => setConfirmEnableKey(null)}>
                                            {t('common.buttons.cancel')}
                                          </Button>
                                          <Button size='sm' onClick={() => handleToggleEnable(key)} disabled={isPending}>
                                            {t('common.buttons.confirm')}
                                          </Button>
                                        </div>
                                      </div>
                                    </PopoverContent>
                                  </Popover>
                                  {isQuotaDisabled && (
                                    <Popover
                                      open={confirmKeepDisabledKey === key}
                                      onOpenChange={(o) => setConfirmKeepDisabledKey(o ? key : null)}
                                    >
                                      <PopoverTrigger asChild>
                                        <Button size='sm' variant='outline' className='h-7 px-2' disabled={isPending}>
                                          {t('channels.dialogs.keyManagement.keepDisabled')}
                                        </Button>
                                      </PopoverTrigger>
                                      <PopoverContent className='w-72'>
                                        <div className='flex flex-col gap-3'>
                                          <p className='text-sm'>
                                            {t('channels.dialogs.keyManagement.confirmKeepDisabled')}
                                          </p>
                                          <div className='flex justify-end gap-2'>
                                            <Button size='sm' variant='outline' onClick={() => setConfirmKeepDisabledKey(null)}>
                                              {t('common.buttons.cancel')}
                                            </Button>
                                            <Button size='sm' onClick={() => handleToggleDisable(key)} disabled={isPending}>
                                              {t('common.buttons.confirm')}
                                            </Button>
                                          </div>
                                        </div>
                                      </PopoverContent>
                                    </Popover>
                                  )}
                                </>
                              ) : (
                                <Popover open={confirmDisableKey === key} onOpenChange={(o) => setConfirmDisableKey(o ? key : null)}>
                                  <PopoverTrigger asChild>
                                    <Button size='sm' variant='ghost' className='h-7 w-7 p-0' aria-label={t('channels.dialogs.keyManagement.disable')} disabled={isPending || enabledCredentialCount <= 1}>
                                      <IconAlertTriangle className='h-4 w-4' />
                                    </Button>
                                  </PopoverTrigger>
                                  <PopoverContent className='w-64'>
                                    <div className='flex flex-col gap-3'>
                                      <p className='text-sm'>{t('channels.dialogs.keyManagement.confirmDisable')}</p>
                                      <div className='flex justify-end gap-2'>
                                        <Button size='sm' variant='outline' onClick={() => setConfirmDisableKey(null)}>
                                          {t('common.buttons.cancel')}
                                        </Button>
                                        <Button size='sm' onClick={() => handleToggleDisable(key)} disabled={isPending}>
                                          {t('common.buttons.confirm')}
                                        </Button>
                                      </div>
                                    </div>
                                  </PopoverContent>
                                </Popover>
                              )}

                              <Popover open={confirmDeleteKey === key} onOpenChange={(o) => setConfirmDeleteKey(o ? key : null)}>
                                <PopoverTrigger asChild>
                                  <Button size='sm' variant='ghost' className='text-destructive h-7 w-7 p-0' aria-label={t('channels.dialogs.keyManagement.delete')} disabled={isPending || isLastKey || (!isDisabled && enabledCredentialCount <= 1)}>
                                    <IconTrash className='h-4 w-4' />
                                  </Button>
                                </PopoverTrigger>
                                <PopoverContent className='w-64'>
                                  <div className='flex flex-col gap-3'>
                                    <p className='text-sm'>{t('channels.dialogs.keyManagement.confirmDelete')}</p>
                                    <div className='flex justify-end gap-2'>
                                      <Button size='sm' variant='outline' onClick={() => setConfirmDeleteKey(null)}>
                                        {t('common.buttons.cancel')}
                                      </Button>
                                      <Button size='sm' variant='destructive' onClick={() => handleDeleteSingle(key)} disabled={isPending}>
                                        {t('common.buttons.confirm')}
                                      </Button>
                                    </div>
                                  </div>
                                </PopoverContent>
                              </Popover>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </div>

          {/* Service account rows come after the API keys and act on credentialRef only:
              the JSON body never appears in the table, the copy action, or a tooltip. */}
          {isVertexChannel && (
            <div className='flex shrink-0 flex-col overflow-hidden rounded-lg border'>
              <div className='flex flex-wrap items-center justify-between gap-4 border-b bg-muted/40 px-4 py-2'>
                <div className='flex items-center gap-2'>
                  <IconKey className='text-muted-foreground h-4 w-4' />
                  <span className='text-sm font-medium'>{t('channels.dialogs.keyManagement.serviceAccountTitle')}</span>
                  <span className='text-muted-foreground text-xs'>
                    {t('channels.dialogs.keyManagement.serviceAccountCount', { count: serviceAccounts.length })}
                  </span>
                </div>
                <Button size='sm' variant='outline' onClick={() => setOpen('edit')}>
                  <IconPencil className='mr-1 h-3.5 w-3.5' />
                  {t('channels.dialogs.keyManagement.serviceAccountManage')}
                </Button>
              </div>

              <div className='max-h-64 overflow-y-auto'>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('channels.dialogs.keyManagement.serviceAccountColumn')}</TableHead>
                      <TableHead className='w-32'>{t('channels.dialogs.keyManagement.serviceAccountProjectColumn')}</TableHead>
                      <TableHead className='w-40'>{t('channels.dialogs.keyManagement.statusColumn')}</TableHead>
                      <TableHead className='w-28'>{t('channels.dialogs.keyManagement.latencyColumn')}</TableHead>
                      <TableHead className='w-36'>{t('channels.dialogs.keyManagement.actionsColumn')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {serviceAccounts.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className='h-20 text-center text-sm text-muted-foreground'>
                          {t('channels.dialogs.keyManagement.serviceAccountEmpty')}
                        </TableCell>
                      </TableRow>
                    ) : (
                      serviceAccounts.map((account, index) => {
                        const credentialRef = account.credentialRef ?? '';
                        const identity = getVertexServiceAccountIdentity(account.jsonData);
                        const isTesting = credentialRef.length > 0 && testingKey === credentialRef;
                        const isDisabled = credentialRef.length > 0 && isKeyDisabled(credentialRef);
                        const result = credentialRef.length > 0 ? getKeyResult(credentialRef) : undefined;
                        const displayName = identity.clientEmail || maskVertexCredentialRef(credentialRef);
                        return (
                          <TableRow key={credentialRef || `${identity.clientEmail}-${index}`}>
                            <TableCell className='font-medium'>
                              <div className='flex items-center gap-2'>
                                {isTesting && <IconLoader2 className='h-3 w-3 animate-spin text-muted-foreground' />}
                                <code className='bg-muted rounded px-2 py-0.5 font-mono text-xs'>
                                  {result ? result.keyPrefix : displayName}
                                </code>
                              </div>
                              {result?.error && (
                                <div className='mt-1 flex items-start gap-1 text-xs text-destructive'>
                                  <IconAlertTriangle className='mt-0.5 h-3 w-3 shrink-0' />
                                  <span className='whitespace-normal break-all'>{displayError(result.error)}</span>
                                </div>
                              )}
                            </TableCell>
                            <TableCell>
                              <div className='font-mono text-xs'>{account.projectID || '-'}</div>
                              <div className='text-muted-foreground text-xs'>{account.region || 'global'}</div>
                            </TableCell>
                            <TableCell>
                              {isDisabled ? (
                                <Badge variant='secondary'>{t('channels.dialogs.keyManagement.disabled')}</Badge>
                              ) : result ? (
                                result.success ? (
                                  <Badge variant='default' className='border-green-200 bg-green-100 text-green-800'>
                                    {t('channels.dialogs.keyManagement.success')}
                                  </Badge>
                                ) : (
                                  <Badge variant='destructive'>{t('channels.dialogs.keyManagement.failed')}</Badge>
                                )
                              ) : (
                                <span className='text-muted-foreground'>-</span>
                              )}
                            </TableCell>
                            <TableCell>{result && result.latency > 0 ? `${result.latency.toFixed(2)}s` : '-'}</TableCell>
                            <TableCell>
                              <div className='flex items-center gap-0.5'>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button
                                      size='sm'
                                      variant='ghost'
                                      className='h-7 w-7 p-0'
                                      onClick={() => handleTestSingle(credentialRef)}
                                      aria-label={t('channels.dialogs.keyManagement.test')}
                                      disabled={isPending || credentialRef.length === 0}
                                    >
                                      <IconPlayerPlay className='h-4 w-4' />
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>{t('channels.dialogs.keyManagement.test')}</TooltipContent>
                                </Tooltip>

                                {isDisabled ? (
                                  <Popover
                                    open={confirmEnableKey === credentialRef}
                                    onOpenChange={(o) => setConfirmEnableKey(o ? credentialRef : null)}
                                  >
                                    <PopoverTrigger asChild>
                                      <Button size='sm' variant='ghost' className='h-7 w-7 p-0' disabled={isPending} aria-label={t('channels.dialogs.keyManagement.enable')}>
                                        <IconRefresh className='h-4 w-4' />
                                      </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className='w-64'>
                                      <div className='flex flex-col gap-3'>
                                        <p className='text-sm'>{t('channels.dialogs.keyManagement.confirmEnable')}</p>
                                        <div className='flex justify-end gap-2'>
                                          <Button size='sm' variant='outline' onClick={() => setConfirmEnableKey(null)}>
                                            {t('common.buttons.cancel')}
                                          </Button>
                                          <Button size='sm' onClick={() => handleToggleEnable(credentialRef)} disabled={isPending}>
                                            {t('common.buttons.confirm')}
                                          </Button>
                                        </div>
                                      </div>
                                    </PopoverContent>
                                  </Popover>
                                ) : (
                                  <Popover
                                    open={confirmDisableKey === credentialRef}
                                    onOpenChange={(o) => setConfirmDisableKey(o ? credentialRef : null)}
                                  >
                                    <PopoverTrigger asChild>
                                      <Button
                                        size='sm'
                                        variant='ghost'
                                        className='h-7 w-7 p-0'
                                        disabled={isPending || enabledCredentialCount <= 1 || credentialRef.length === 0}
                                        aria-label={t('channels.dialogs.keyManagement.disable')}
                                      >
                                        <IconAlertTriangle className='h-4 w-4' />
                                      </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className='w-64'>
                                      <div className='flex flex-col gap-3'>
                                        <p className='text-sm'>{t('channels.dialogs.keyManagement.confirmDisable')}</p>
                                        <div className='flex justify-end gap-2'>
                                          <Button size='sm' variant='outline' onClick={() => setConfirmDisableKey(null)}>
                                            {t('common.buttons.cancel')}
                                          </Button>
                                          <Button size='sm' onClick={() => handleToggleDisable(credentialRef)} disabled={isPending}>
                                            {t('common.buttons.confirm')}
                                          </Button>
                                        </div>
                                      </div>
                                    </PopoverContent>
                                  </Popover>
                                )}

                                <Popover
                                  open={confirmDeleteServiceAccount === credentialRef}
                                  onOpenChange={(o) => setConfirmDeleteServiceAccount(o ? credentialRef : null)}
                                >
                                  <PopoverTrigger asChild>
                                    <Button
                                      size='sm'
                                      variant='ghost'
                                      className='text-destructive h-7 w-7 p-0'
                                      disabled={isPending || isLastKey || (!isDisabled && enabledCredentialCount <= 1) || credentialRef.length === 0}
                                      aria-label={t('channels.dialogs.keyManagement.delete')}
                                    >
                                      <IconTrash className='h-4 w-4' />
                                    </Button>
                                  </PopoverTrigger>
                                  <PopoverContent className='w-64'>
                                    <div className='flex flex-col gap-3'>
                                      <p className='text-sm'>{t('channels.dialogs.keyManagement.confirmDelete')}</p>
                                      <div className='flex justify-end gap-2'>
                                        <Button size='sm' variant='outline' onClick={() => setConfirmDeleteServiceAccount(null)}>
                                          {t('common.buttons.cancel')}
                                        </Button>
                                        <Button
                                          size='sm'
                                          variant='destructive'
                                          onClick={() => handleDeleteServiceAccount(credentialRef)}
                                          disabled={isPending}
                                        >
                                          {t('common.buttons.confirm')}
                                        </Button>
                                      </div>
                                    </div>
                                  </PopoverContent>
                                </Popover>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </div>

        <DialogFooter align='between' className='items-center'>
          <div className='text-muted-foreground text-xs'>
            {isPending ? t('channels.dialogs.keyManagement.processing') : t('channels.dialogs.keyManagement.footerHint')}
          </div>
          <Button variant='outline' disabled={saving} onClick={handleClose}>
            {t('common.buttons.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
