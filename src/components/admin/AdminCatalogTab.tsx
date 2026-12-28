import { Fragment, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Copy,
  Download,
  Eye,
  Loader2,
  PackagePlus,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  adjustAdminLogProductStock,
  createAdminLogCoupon,
  createAdminLogProduct,
  deleteAdminLogCoupon,
  deleteAdminLogProduct,
  deleteAdminLogProductDelivery,
  fetchAdminLogProductDelivery,
  updateAdminLogCoupon,
  updateAdminLogProduct,
  uploadAdminLogProductDelivery,
} from '../../lib/api';
import { useTheme } from '../../lib/theme';
import type { AdminLogCouponRow, LogProductRecord } from '../../lib/types';
import { useToast } from '../Toast';

interface AdminCatalogTabProps {
  products: LogProductRecord[];
  coupons: AdminLogCouponRow[];
  onProductsChange: (products: LogProductRecord[]) => void;
  onCouponsChange: (coupons: AdminLogCouponRow[]) => void;
}

const MAX_DELIVERY_FILE_BYTES = 4 * 1024 * 1024;

function countNonEmptyLines(text: string): number {
  if (!text.trim()) return 0;
  let count = 0;
  for (const line of text.split(/\r?\n/)) {
    if (line.trim().length > 0) count += 1;
  }
  return count;
}

function downloadTextFile(filename: string, lines: string[]): void {
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function AdminCatalogTab({
  products,
  coupons,
  onProductsChange,
  onCouponsChange,
}: AdminCatalogTabProps) {
  const { isDark } = useTheme();
  const toast = useToast();
  const [subTab, setSubTab] = useState<'products' | 'coupons'>('products');

  // Product form
  const [name, setName] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [category, setCategory] = useState('GENERAL');
  const [groupName, setGroupName] = useState('');
  const [price, setPrice] = useState('');
  const [stock, setStock] = useState('0');
  const [imageUrl, setImageUrl] = useState('');
  const [description, setDescription] = useState('');
  const [initialDelivery, setInitialDelivery] = useState('');
  const [isHot, setIsHot] = useState(false);
  const [creatingProduct, setCreatingProduct] = useState(false);
  const createFileInputRef = useRef<HTMLInputElement | null>(null);

  // Coupon form
  const [couponCode, setCouponCode] = useState('');
  const [discountType, setDiscountType] = useState<'percent' | 'fixed'>('percent');
  const [discountValue, setDiscountValue] = useState('');
  const [minSubtotal, setMinSubtotal] = useState('0');
  const [maxUses, setMaxUses] = useState('0');
  const [creatingCoupon, setCreatingCoupon] = useState(false);

  const [busyId, setBusyId] = useState<string | null>(null);

  // Inline delivery / stock editor
  const [activeProductId, setActiveProductId] = useState<string | null>(null);
  const [editorTab, setEditorTab] = useState<'delivery' | 'queue' | 'manual'>('delivery');
  const [selectedOptionId, setSelectedOptionId] = useState('');

  // Delivery upload state
  const [uploadMode, setUploadMode] = useState<'append' | 'replace'>('append');
  const [deliveryDraft, setDeliveryDraft] = useState('');
  const [uploadingDelivery, setUploadingDelivery] = useState(false);
  const rowFileInputRef = useRef<HTMLInputElement | null>(null);

  // Queue viewer state
  const [queueItems, setQueueItems] = useState<string[]>([]);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [confirmClearQueue, setConfirmClearQueue] = useState(false);
  const [removingQueueIdx, setRemovingQueueIdx] = useState<number | null>(null);
  const [clearingQueue, setClearingQueue] = useState(false);

  // Manual stock state
  const [restockMode, setRestockMode] = useState<'add' | 'set'>('add');
  const [restockAmount, setRestockAmount] = useState('10');
  const [savingStock, setSavingStock] = useState(false);

  const initialDeliveryCount = useMemo(
    () => countNonEmptyLines(initialDelivery),
    [initialDelivery]
  );

  const draftDeliveryCount = useMemo(
    () => countNonEmptyLines(deliveryDraft),
    [deliveryDraft]
  );

  const readTextFileInto = async (
    file: File,
    onLoad: (content: string, lineCount: number) => void
  ) => {
    if (file.size > MAX_DELIVERY_FILE_BYTES) {
      toast.error('File is too large. Upload a text file under 4 MB.');
      return;
    }
    const lowerName = file.name.toLowerCase();
    const isTextLike =
      file.type.startsWith('text/') ||
      file.type === 'application/csv' ||
      lowerName.endsWith('.txt') ||
      lowerName.endsWith('.csv') ||
      lowerName.endsWith('.log');
    if (!isTextLike) {
      toast.error('Upload a plain-text file (.txt, .csv, or .log).');
      return;
    }
    try {
      const content = await file.text();
      const count = countNonEmptyLines(content);
      if (count === 0) {
        toast.error('The selected file contains no non-empty lines.');
        return;
      }
      onLoad(content, count);
    } catch {
      toast.error('Could not read the selected file.');
    }
  };

  const handleCreateFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await readTextFileInto(file, (content, count) => {
      setInitialDelivery((prev) => (prev.trim() ? `${prev.trimEnd()}\n${content}` : content));
      toast.success(`Loaded ${count} line${count === 1 ? '' : 's'} from ${file.name}.`);
    });
  };

  const handleRowFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await readTextFileInto(file, (content, count) => {
      setDeliveryDraft((prev) => (prev.trim() ? `${prev.trimEnd()}\n${content}` : content));
      toast.success(`Loaded ${count} line${count === 1 ? '' : 's'} from ${file.name}.`);
    });
  };

  const loadQueue = async (productId: string, optionId?: string) => {
    setLoadingQueue(true);
    setConfirmClearQueue(false);
    try {
      const res = await fetchAdminLogProductDelivery(productId, optionId);
      setQueueItems(res.items);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load queued delivery items.');
      setQueueItems([]);
    } finally {
      setLoadingQueue(false);
    }
  };

  const openEditor = (product: LogProductRecord) => {
    if (activeProductId === product.id) {
      setActiveProductId(null);
      return;
    }
    const nextOptionId = product.options.length > 0 ? product.options[0].id : '';
    setActiveProductId(product.id);
    setEditorTab('delivery');
    setSelectedOptionId(nextOptionId);
    setUploadMode('append');
    setDeliveryDraft('');
    setQueueItems([]);
    setConfirmClearQueue(false);
    setRestockMode('add');
    setRestockAmount('10');
  };

  const handleOptionChange = (product: LogProductRecord, nextOptionId: string) => {
    setSelectedOptionId(nextOptionId);
    setConfirmClearQueue(false);
    if (editorTab === 'queue') {
      void loadQueue(product.id, nextOptionId || undefined);
    }
  };

  const handleSwitchEditorTab = (
    product: LogProductRecord,
    nextTab: 'delivery' | 'queue' | 'manual'
  ) => {
    setEditorTab(nextTab);
    setConfirmClearQueue(false);
    if (nextTab === 'queue') {
      void loadQueue(
        product.id,
        product.options.length > 0 ? selectedOptionId || product.options[0].id : undefined
      );
    }
  };

  const handleUploadDelivery = async (e: FormEvent, product: LogProductRecord) => {
    e.preventDefault();
    if (uploadMode === 'append' && draftDeliveryCount === 0) {
      toast.error('Paste or upload at least one delivery item.');
      return;
    }
    if (product.options.length > 1 && !selectedOptionId) {
      toast.error('Select a product option first.');
      return;
    }

    setUploadingDelivery(true);
    try {
      const res = await uploadAdminLogProductDelivery(product.id, {
        content: deliveryDraft,
        mode: uploadMode,
        optionId: product.options.length > 0 ? selectedOptionId || product.options[0].id : undefined,
      });
      onProductsChange(products.map((p) => (p.id === res.product.id ? res.product : p)));
      setDeliveryDraft('');
      toast.success(
        uploadMode === 'replace'
          ? `Replaced delivery queue for "${res.product.name}" (${res.queueCount} item${res.queueCount === 1 ? '' : 's'}).`
          : `Uploaded ${res.addedCount} item${res.addedCount === 1 ? '' : 's'} to "${res.product.name}" (stock now ${res.newStock}).`
      );
      if (uploadMode === 'replace' && res.queueCount === 0) {
        setQueueItems([]);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to upload delivery content.');
    } finally {
      setUploadingDelivery(false);
    }
  };

  const handleRemoveQueueItem = async (product: LogProductRecord, index: number) => {
    setRemovingQueueIdx(index);
    try {
      const optionId = product.options.length > 0 ? selectedOptionId || product.options[0].id : undefined;
      const res = await deleteAdminLogProductDelivery(product.id, { optionId, index });
      onProductsChange(products.map((p) => (p.id === res.product.id ? res.product : p)));
      setQueueItems((prev) => prev.filter((_, i) => i !== index));
      toast.success('Removed delivery item.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to remove delivery item.');
    } finally {
      setRemovingQueueIdx(null);
    }
  };

  const handleClearQueue = async (product: LogProductRecord) => {
    setClearingQueue(true);
    try {
      const optionId = product.options.length > 0 ? selectedOptionId || product.options[0].id : undefined;
      const res = await deleteAdminLogProductDelivery(product.id, { optionId });
      onProductsChange(products.map((p) => (p.id === res.product.id ? res.product : p)));
      setQueueItems([]);
      setConfirmClearQueue(false);
      toast.success('Cleared delivery queue.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to clear delivery queue.');
    } finally {
      setClearingQueue(false);
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied.`);
    } catch {
      toast.error('Unable to copy to clipboard.');
    }
  };

  const handleSaveManualStock = async (e: FormEvent, product: LogProductRecord) => {
    e.preventDefault();
    const parsed = Number(restockAmount);
    const min = restockMode === 'add' ? 1 : 0;
    if (!Number.isInteger(parsed) || parsed < min || parsed > 1_000_000) {
      toast.error(
        restockMode === 'add'
          ? 'Enter a whole number between 1 and 1,000,000.'
          : 'Enter a whole number between 0 and 1,000,000.'
      );
      return;
    }
    if (product.options.length > 1 && !selectedOptionId) {
      toast.error('Select a product option first.');
      return;
    }

    setSavingStock(true);
    try {
      const res = await adjustAdminLogProductStock(product.id, {
        amount: parsed,
        mode: restockMode,
        optionId: product.options.length > 0 ? selectedOptionId || product.options[0].id : undefined,
      });
      onProductsChange(products.map((p) => (p.id === res.product.id ? res.product : p)));
      toast.success(
        restockMode === 'add'
          ? `Added +${parsed} stock to "${res.product.name}" (now ${res.newStock}).`
          : `Updated stock for "${res.product.name}" to ${res.newStock}.`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update stock.');
    } finally {
      setSavingStock(false);
    }
  };

  const handleCreateProduct = async (e: FormEvent) => {
    e.preventDefault();
    const numPrice = Number(price);
    const numStock = initialDeliveryCount > 0 ? initialDeliveryCount : Math.floor(Number(stock));
    if (!name.trim() || !Number.isFinite(numPrice) || numPrice < 0 || numStock < 0) {
      toast.error('Enter a valid product name, price, and stock.');
      return;
    }
    setCreatingProduct(true);
    try {
      const res = await createAdminLogProduct({
        name: name.trim(),
        subtitle: subtitle.trim(),
        category: category.trim().toUpperCase() || 'GENERAL',
        groupName: groupName.trim(),
        price: numPrice,
        stock: numStock,
        deliveryContent: initialDeliveryCount > 0 ? initialDelivery : undefined,
        imageUrl: imageUrl.trim() || undefined,
        description: description.trim(),
        isHot,
        active: true,
      });
      onProductsChange([res.product, ...products]);
      setName('');
      setSubtitle('');
      setGroupName('');
      setPrice('');
      setStock('0');
      setImageUrl('');
      setDescription('');
      setInitialDelivery('');
      setIsHot(false);
      toast.success(
        initialDeliveryCount > 0
          ? `Added "${res.product.name}" with ${initialDeliveryCount} delivery item${initialDeliveryCount === 1 ? '' : 's'}.`
          : `Added "${res.product.name}".`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to add product.');
    } finally {
      setCreatingProduct(false);
    }
  };

  const handleToggleProduct = async (product: LogProductRecord, field: 'active' | 'isHot') => {
    setBusyId(product.id);
    try {
      const res = await updateAdminLogProduct(product.id, { [field]: !product[field] });
      onProductsChange(products.map((p) => (p.id === res.product.id ? res.product : p)));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update product.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteProduct = async (id: string) => {
    setBusyId(id);
    try {
      await deleteAdminLogProduct(id);
      onProductsChange(products.filter((p) => p.id !== id));
      if (activeProductId === id) setActiveProductId(null);
      toast.success('Product deleted.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete product.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateCoupon = async (e: FormEvent) => {
    e.preventDefault();
    const numVal = Number(discountValue);
    if (!couponCode.trim() || !Number.isFinite(numVal) || numVal <= 0) {
      toast.error('Enter a coupon code and positive discount value.');
      return;
    }
    setCreatingCoupon(true);
    try {
      const res = await createAdminLogCoupon({
        code: couponCode.trim().toUpperCase(),
        discountType,
        discountValue: numVal,
        minSubtotal: Number(minSubtotal) || 0,
        maxUses: Math.floor(Number(maxUses) || 0),
      });
      onCouponsChange([res.coupon, ...coupons]);
      setCouponCode('');
      setDiscountValue('');
      setMinSubtotal('0');
      setMaxUses('0');
      toast.success(`Coupon ${res.coupon.code} created.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to create coupon.');
    } finally {
      setCreatingCoupon(false);
    }
  };

  const handleToggleCoupon = async (coupon: AdminLogCouponRow) => {
    setBusyId(coupon.id);
    try {
      const res = await updateAdminLogCoupon(coupon.id, { active: !coupon.active });
      onCouponsChange(coupons.map((c) => (c.id === res.coupon.id ? res.coupon : c)));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update coupon.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteCoupon = async (id: string) => {
    setBusyId(id);
    try {
      await deleteAdminLogCoupon(id);
      onCouponsChange(coupons.filter((c) => c.id !== id));
      toast.success('Coupon deleted.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete coupon.');
    } finally {
      setBusyId(null);
    }
  };

  const cardClass = isDark
    ? 'border-white/[0.1] bg-[#141416]/95'
    : 'border-zinc-200 bg-white shadow-xs';
  const inputClass = isDark
    ? 'border-white/[0.12] bg-[#0f0f12] text-white placeholder-zinc-500 focus:border-white/25'
    : 'border-zinc-300 bg-white text-zinc-950 placeholder-zinc-400 focus:border-zinc-500';

  return (
    <div className="space-y-5">
      <input
        ref={createFileInputRef}
        type="file"
        accept=".txt,.csv,.log,text/plain,text/csv"
        onChange={(e) => void handleCreateFileChange(e)}
        className="hidden"
      />
      <input
        ref={rowFileInputRef}
        type="file"
        accept=".txt,.csv,.log,text/plain,text/csv"
        onChange={(e) => void handleRowFileChange(e)}
        className="hidden"
      />

      <div
        role="tablist"
        className={`inline-flex w-fit items-center gap-1 rounded-xl border p-1 ${
          isDark ? 'border-white/[0.08] bg-[#121215]' : 'border-zinc-200 bg-zinc-100'
        }`}
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'products'}
          onClick={() => setSubTab('products')}
          className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
            subTab === 'products'
              ? isDark
                ? 'bg-zinc-800 text-white'
                : 'bg-white text-zinc-950 shadow-xs'
              : isDark
                ? 'text-zinc-400 hover:text-white'
                : 'text-zinc-600 hover:text-zinc-950'
          }`}
        >
          Products ({products.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'coupons'}
          onClick={() => setSubTab('coupons')}
          className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
            subTab === 'coupons'
              ? isDark
                ? 'bg-zinc-800 text-white'
                : 'bg-white text-zinc-950 shadow-xs'
              : isDark
                ? 'text-zinc-400 hover:text-white'
                : 'text-zinc-600 hover:text-zinc-950'
          }`}
        >
          Coupons ({coupons.length})
        </button>
      </div>

      {subTab === 'products' ? (
        <>
          <form
            onSubmit={(e) => void handleCreateProduct(e)}
            className={`space-y-3 rounded-2xl border p-5 ${cardClass}`}
          >
            <h2 className={`text-[16px] font-semibold ${isDark ? 'text-white' : 'text-zinc-950'}`}>
              Add log product
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Product name *"
                className={`h-10 rounded-xl border px-3 text-[13.5px] focus:outline-none ${inputClass}`}
              />
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Subtitle"
                className={`h-10 rounded-xl border px-3 text-[13.5px] focus:outline-none ${inputClass}`}
              />
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Category (e.g. GENERAL)"
                className={`h-10 rounded-xl border px-3 text-[13.5px] focus:outline-none ${inputClass}`}
              />
              <input
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Group name"
                className={`h-10 rounded-xl border px-3 text-[13.5px] focus:outline-none ${inputClass}`}
              />
              <input
                type="number"
                step="0.01"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="Price ($) *"
                className={`h-10 rounded-xl border px-3 font-mono text-[13.5px] tabular-nums focus:outline-none ${inputClass}`}
              />
              <input
                type="number"
                min="0"
                step="1"
                disabled={initialDeliveryCount > 0}
                value={initialDeliveryCount > 0 ? String(initialDeliveryCount) : stock}
                onChange={(e) => setStock(e.target.value)}
                placeholder="Manual stock (if no upload)"
                className={`h-10 rounded-xl border px-3 font-mono text-[13.5px] tabular-nums focus:outline-none disabled:opacity-60 ${inputClass}`}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="Image URL (optional)"
                className={`h-10 rounded-xl border px-3 text-[13.5px] focus:outline-none ${inputClass}`}
              />
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short description (optional)"
                className={`h-10 rounded-xl border px-3 text-[13.5px] focus:outline-none ${inputClass}`}
              />
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="create-delivery-content"
                  className={`text-[12.5px] font-medium ${isDark ? 'text-zinc-300' : 'text-zinc-700'}`}
                >
                  Delivery content (optional — one item per line, auto-sets stock)
                </label>
                <div className="flex items-center gap-2">
                  {initialDeliveryCount > 0 && (
                    <span className="font-mono text-[12px] text-emerald-500 tabular-nums">
                      {initialDeliveryCount} item{initialDeliveryCount === 1 ? '' : 's'} queued
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => createFileInputRef.current?.click()}
                    className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium ${
                      isDark
                        ? 'border-white/[0.12] text-zinc-200 hover:bg-white/[0.06]'
                        : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100'
                    }`}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload file</span>
                  </button>
                </div>
              </div>
              <textarea
                id="create-delivery-content"
                rows={3}
                value={initialDelivery}
                onChange={(e) => setInitialDelivery(e.target.value)}
                placeholder="Paste delivery items here, one per line, or upload a .txt / .csv file..."
                className={`w-full rounded-xl border px-3 py-2 font-mono text-[12.5px] focus:outline-none ${inputClass}`}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex cursor-pointer items-center gap-2 text-[13.5px]">
                <input
                  type="checkbox"
                  checked={isHot}
                  onChange={(e) => setIsHot(e.target.checked)}
                  className="h-4 w-4 rounded accent-red-500"
                />
                <span>Highlight as Hot</span>
              </label>

              <button
                type="submit"
                disabled={creatingProduct}
                className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-4 text-[13.5px] font-semibold disabled:opacity-50 ${
                  isDark
                    ? 'bg-zinc-100 text-zinc-950 hover:bg-white'
                    : 'bg-zinc-900 text-white hover:bg-zinc-800'
                }`}
              >
                {creatingProduct ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                <span>Add product</span>
              </button>
            </div>
          </form>

          {products.length === 0 ? (
            <div
              className={`rounded-2xl border border-dashed px-6 py-12 text-center text-[14px] ${
                isDark ? 'border-white/[0.12] text-zinc-400' : 'border-zinc-300 text-zinc-600'
              }`}
            >
              No products added yet.
            </div>
          ) : (
            <div className={`overflow-x-auto rounded-2xl border ${cardClass}`}>
              <table className="w-full min-w-[700px] text-left text-[13.5px]">
                <thead
                  className={`border-b text-[12px] font-medium ${
                    isDark ? 'border-white/[0.08] text-zinc-400' : 'border-zinc-200 text-zinc-500'
                  }`}
                >
                  <tr>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3 text-right">Price</th>
                    <th className="px-4 py-3 text-right">Stock</th>
                    <th className="px-4 py-3">Visibility</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isDark ? 'divide-white/[0.06]' : 'divide-zinc-100'}`}>
                  {products.map((p) => {
                    const busy = busyId === p.id;
                    const isOpen = activeProductId === p.id;
                    const activeOption =
                      p.options.length > 0
                        ? p.options.find((o) => o.id === selectedOptionId) ?? p.options[0]
                        : null;
                    const currentTargetStock = activeOption ? activeOption.stock : p.stock;
                    const targetDeliveryCount = activeOption
                      ? activeOption.deliveryCount ?? 0
                      : p.deliveryCount ?? 0;
                    const totalDeliveryCount = p.deliveryCount ?? 0;
                    const hasQueuedDelivery = targetDeliveryCount > 0;

                    const parsedAmount = Number(restockAmount);
                    const isValidAmount =
                      restockAmount.trim() !== '' &&
                      Number.isInteger(parsedAmount) &&
                      parsedAmount >= (restockMode === 'add' ? 1 : 0) &&
                      parsedAmount <= 1_000_000;
                    const projectedManualStock = isValidAmount
                      ? restockMode === 'add'
                        ? currentTargetStock + parsedAmount
                        : parsedAmount
                      : null;

                    const projectedDeliveryStock =
                      uploadMode === 'replace'
                        ? draftDeliveryCount
                        : targetDeliveryCount + draftDeliveryCount;

                    return (
                      <Fragment key={p.id}>
                        <tr>
                          <td className="px-4 py-3">
                            <div className="font-medium">{p.name}</div>
                            {p.subtitle && (
                              <div className="text-[12px] text-zinc-500">{p.subtitle}</div>
                            )}
                            {p.options.length > 1 && (
                              <div className="mt-0.5 text-[11.5px] text-zinc-500">
                                {p.options.length} options
                              </div>
                            )}
                          </td>
                          <td className={`px-4 py-3 ${isDark ? 'text-zinc-300' : 'text-zinc-700'}`}>
                            {p.category}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            ${p.price.toFixed(2)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            <span
                              className={
                                p.stock === 0
                                  ? isDark
                                    ? 'text-red-400'
                                    : 'text-red-600'
                                  : undefined
                              }
                            >
                              {p.stock}
                            </span>
                            {totalDeliveryCount > 0 ? (
                              <div
                                className={`font-sans text-[11px] font-medium ${
                                  isDark ? 'text-emerald-400' : 'text-emerald-700'
                                }`}
                              >
                                {totalDeliveryCount} loaded
                              </div>
                            ) : p.stock === 0 ? (
                              <div
                                className={`font-sans text-[11px] font-medium ${
                                  isDark ? 'text-red-400' : 'text-red-600'
                                }`}
                              >
                                Out of stock
                              </div>
                            ) : (
                              <div className="font-sans text-[11px] text-zinc-500">Manual</div>
                            )}
                          </td>
                          <td
                            className={`px-4 py-3 font-medium ${
                              p.active
                                ? isDark
                                  ? 'text-emerald-400'
                                  : 'text-emerald-700'
                                : isDark
                                  ? 'text-zinc-400'
                                  : 'text-zinc-500'
                            }`}
                          >
                            {p.active ? 'Active' : 'Hidden'}
                            {p.isHot ? ' · Hot' : ''}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => openEditor(p)}
                                className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium ${
                                  isOpen
                                    ? isDark
                                      ? 'border-white/30 bg-white/10 text-white'
                                      : 'border-zinc-900 bg-zinc-900 text-white'
                                    : isDark
                                      ? 'border-white/[0.12] text-zinc-100 hover:bg-white/[0.06]'
                                      : 'border-zinc-300 text-zinc-800 hover:bg-zinc-100'
                                }`}
                              >
                                <PackagePlus className="h-3.5 w-3.5" />
                                <span>Stock & delivery</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleToggleProduct(p, 'isHot')}
                                className={`h-8 cursor-pointer rounded-lg border px-2.5 text-[12px] font-medium ${
                                  isDark
                                    ? 'border-white/[0.12] text-zinc-200 hover:bg-white/[0.06]'
                                    : 'border-zinc-300 text-zinc-700 hover:bg-zinc-100'
                                }`}
                              >
                                {p.isHot ? 'Unmark hot' : 'Hot'}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleToggleProduct(p, 'active')}
                                className={`h-8 cursor-pointer rounded-lg border px-2.5 text-[12px] font-medium ${
                                  isDark
                                    ? 'border-white/[0.12] text-zinc-200 hover:bg-white/[0.06]'
                                    : 'border-zinc-300 text-zinc-700 hover:bg-zinc-100'
                                }`}
                              >
                                {p.active ? 'Hide' : 'Show'}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                aria-label={`Delete ${p.name}`}
                                onClick={() => void handleDeleteProduct(p.id)}
                                className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border ${
                                  isDark
                                    ? 'border-white/[0.12] text-red-400 hover:bg-red-950/30'
                                    : 'border-zinc-300 text-red-600 hover:bg-red-50'
                                }`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className={isDark ? 'bg-white/[0.02]' : 'bg-zinc-50/90'}>
                            <td colSpan={6} className="px-4 py-4">
                              <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2.5">
                                  <div
                                    className={`inline-flex items-center rounded-lg border p-0.5 text-[12px] ${
                                      isDark
                                        ? 'border-white/[0.1] bg-[#0f0f12]'
                                        : 'border-zinc-200 bg-white'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => handleSwitchEditorTab(p, 'delivery')}
                                      className={`cursor-pointer rounded-md px-2.5 py-1 font-medium ${
                                        editorTab === 'delivery'
                                          ? isDark
                                            ? 'bg-zinc-800 text-white'
                                            : 'bg-zinc-900 text-white'
                                          : isDark
                                            ? 'text-zinc-400 hover:text-white'
                                            : 'text-zinc-600 hover:text-zinc-950'
                                      }`}
                                    >
                                      Upload delivery
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleSwitchEditorTab(p, 'queue')}
                                      className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                                        editorTab === 'queue'
                                          ? isDark
                                            ? 'bg-zinc-800 text-white'
                                            : 'bg-zinc-900 text-white'
                                          : isDark
                                            ? 'text-zinc-400 hover:text-white'
                                            : 'text-zinc-600 hover:text-zinc-950'
                                      }`}
                                    >
                                      <Eye className="h-3 w-3" />
                                      <span className="tabular-nums">
                                        Queue ({targetDeliveryCount})
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleSwitchEditorTab(p, 'manual')}
                                      className={`cursor-pointer rounded-md px-2.5 py-1 font-medium ${
                                        editorTab === 'manual'
                                          ? isDark
                                            ? 'bg-zinc-800 text-white'
                                            : 'bg-zinc-900 text-white'
                                          : isDark
                                            ? 'text-zinc-400 hover:text-white'
                                            : 'text-zinc-600 hover:text-zinc-950'
                                      }`}
                                    >
                                      Manual count
                                    </button>
                                  </div>

                                  {p.options.length > 1 && (
                                    <select
                                      value={selectedOptionId}
                                      onChange={(e) => handleOptionChange(p, e.target.value)}
                                      aria-label="Product option"
                                      className={`h-8 rounded-lg border px-2.5 text-[12px] focus:outline-none ${inputClass}`}
                                    >
                                      {p.options.map((opt) => (
                                        <option key={opt.id} value={opt.id}>
                                          {opt.label} ({opt.deliveryCount ?? 0} loaded · stock{' '}
                                          {opt.stock})
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                </div>

                                {editorTab === 'delivery' && (
                                  <form
                                    onSubmit={(e) => void handleUploadDelivery(e, p)}
                                    className="space-y-3"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <div
                                          className={`inline-flex items-center rounded-lg border p-0.5 text-[12px] ${
                                            isDark
                                              ? 'border-white/[0.1] bg-[#0f0f12]'
                                              : 'border-zinc-200 bg-white'
                                          }`}
                                        >
                                          <button
                                            type="button"
                                            onClick={() => setUploadMode('append')}
                                            className={`cursor-pointer rounded-md px-2.5 py-1 font-medium ${
                                              uploadMode === 'append'
                                                ? isDark
                                                  ? 'bg-zinc-800 text-white'
                                                  : 'bg-zinc-900 text-white'
                                                : isDark
                                                  ? 'text-zinc-400 hover:text-white'
                                                  : 'text-zinc-600 hover:text-zinc-950'
                                            }`}
                                          >
                                            Append
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setUploadMode('replace')}
                                            className={`cursor-pointer rounded-md px-2.5 py-1 font-medium ${
                                              uploadMode === 'replace'
                                                ? isDark
                                                  ? 'bg-zinc-800 text-white'
                                                  : 'bg-zinc-900 text-white'
                                                : isDark
                                                  ? 'text-zinc-400 hover:text-white'
                                                  : 'text-zinc-600 hover:text-zinc-950'
                                            }`}
                                          >
                                            Replace queue
                                          </button>
                                        </div>

                                        <button
                                          type="button"
                                          onClick={() => rowFileInputRef.current?.click()}
                                          className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium ${
                                            isDark
                                              ? 'border-white/[0.12] text-zinc-200 hover:bg-white/[0.06]'
                                              : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100'
                                          }`}
                                        >
                                          <Upload className="h-3.5 w-3.5" />
                                          <span>Upload .txt / .csv</span>
                                        </button>
                                      </div>

                                      <span
                                        className={`text-[12px] tabular-nums ${
                                          isDark ? 'text-zinc-400' : 'text-zinc-600'
                                        }`}
                                      >
                                        {draftDeliveryCount} line
                                        {draftDeliveryCount === 1 ? '' : 's'} ready · Stock:{' '}
                                        <span className="font-mono">{currentTargetStock}</span> →{' '}
                                        <span
                                          className={`font-mono font-semibold ${
                                            isDark ? 'text-white' : 'text-zinc-950'
                                          }`}
                                        >
                                          {projectedDeliveryStock}
                                        </span>
                                      </span>
                                    </div>

                                    <textarea
                                      rows={5}
                                      value={deliveryDraft}
                                      onChange={(e) => setDeliveryDraft(e.target.value)}
                                      placeholder="Paste one delivery item per line (delivered FIFO on purchase). Blank lines are ignored."
                                      className={`w-full rounded-xl border px-3 py-2 font-mono text-[12.5px] leading-relaxed focus:outline-none ${inputClass}`}
                                    />

                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <p
                                        className={`text-[12px] ${
                                          isDark ? 'text-zinc-500' : 'text-zinc-500'
                                        }`}
                                      >
                                        Delivery content is stored privately and only sent to the
                                        buyer after purchase. Stock syncs automatically to the queue
                                        count.
                                      </p>
                                      <div className="inline-flex items-center gap-2">
                                        <button
                                          type="button"
                                          disabled={uploadingDelivery}
                                          onClick={() => setActiveProductId(null)}
                                          className={`h-9 cursor-pointer rounded-lg border px-3 text-[12.5px] font-medium ${
                                            isDark
                                              ? 'border-white/[0.12] text-zinc-300 hover:bg-white/[0.06]'
                                              : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100'
                                          }`}
                                        >
                                          Close
                                        </button>
                                        <button
                                          type="submit"
                                          disabled={
                                            uploadingDelivery ||
                                            (uploadMode === 'append' && draftDeliveryCount === 0)
                                          }
                                          className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3.5 text-[12.5px] font-semibold disabled:opacity-50 ${
                                            isDark
                                              ? 'bg-zinc-100 text-zinc-950 hover:bg-white'
                                              : 'bg-zinc-900 text-white hover:bg-zinc-800'
                                          }`}
                                        >
                                          {uploadingDelivery ? (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                          ) : (
                                            <Upload className="h-3.5 w-3.5" />
                                          )}
                                          <span>
                                            {uploadMode === 'replace'
                                              ? `Replace with ${draftDeliveryCount}`
                                              : `Upload ${draftDeliveryCount} item${draftDeliveryCount === 1 ? '' : 's'}`}
                                          </span>
                                        </button>
                                      </div>
                                    </div>
                                  </form>
                                )}

                                {editorTab === 'queue' && (
                                  <div className="space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span
                                        className={`text-[12.5px] tabular-nums ${
                                          isDark ? 'text-zinc-400' : 'text-zinc-600'
                                        }`}
                                      >
                                        {loadingQueue
                                          ? 'Loading queue...'
                                          : `${queueItems.length} item${queueItems.length === 1 ? '' : 's'} waiting for delivery`}
                                      </span>
                                      {queueItems.length > 0 && (
                                        <div className="inline-flex items-center gap-2">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              downloadTextFile(
                                                `${p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'product'}-queue.txt`,
                                                queueItems
                                              )
                                            }
                                            className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium ${
                                              isDark
                                                ? 'border-white/[0.12] text-zinc-200 hover:bg-white/[0.06]'
                                                : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100'
                                            }`}
                                          >
                                            <Download className="h-3.5 w-3.5" />
                                            <span>Download .txt</span>
                                          </button>
                                          {confirmClearQueue ? (
                                            <div className="inline-flex items-center gap-1.5">
                                              <button
                                                type="button"
                                                disabled={clearingQueue}
                                                onClick={() => void handleClearQueue(p)}
                                                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-red-600 px-2.5 text-[12px] font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                                              >
                                                {clearingQueue && (
                                                  <Loader2 className="h-3 w-3 animate-spin" />
                                                )}
                                                <span>Confirm clear</span>
                                              </button>
                                              <button
                                                type="button"
                                                disabled={clearingQueue}
                                                onClick={() => setConfirmClearQueue(false)}
                                                className={`h-8 cursor-pointer rounded-lg border px-2.5 text-[12px] ${
                                                  isDark
                                                    ? 'border-white/[0.12] text-zinc-300'
                                                    : 'border-zinc-300 bg-white text-zinc-700'
                                                }`}
                                              >
                                                Cancel
                                              </button>
                                            </div>
                                          ) : (
                                            <button
                                              type="button"
                                              onClick={() => setConfirmClearQueue(true)}
                                              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium ${
                                                isDark
                                                  ? 'border-white/[0.12] text-red-400 hover:bg-red-950/30'
                                                  : 'border-zinc-300 bg-white text-red-600 hover:bg-red-50'
                                              }`}
                                            >
                                              <Trash2 className="h-3.5 w-3.5" />
                                              <span>Clear all</span>
                                            </button>
                                          )}
                                        </div>
                                      )}
                                    </div>

                                    {loadingQueue ? (
                                      <div className="flex items-center justify-center py-6">
                                        <Loader2 className="h-4 w-4 animate-spin text-zinc-500" />
                                      </div>
                                    ) : queueItems.length === 0 ? (
                                      <div
                                        className={`rounded-xl border border-dashed px-4 py-6 text-center text-[13px] ${
                                          isDark
                                            ? 'border-white/[0.12] text-zinc-400'
                                            : 'border-zinc-300 text-zinc-500'
                                        }`}
                                      >
                                        No delivery content uploaded yet. Use Upload delivery to add
                                        items.
                                      </div>
                                    ) : (
                                      <ul
                                        className={`max-h-60 divide-y overflow-y-auto rounded-xl border ${
                                          isDark
                                            ? 'divide-white/[0.06] border-white/[0.1] bg-[#0f0f12]'
                                            : 'divide-zinc-200 border-zinc-200 bg-white'
                                        }`}
                                      >
                                        {queueItems.map((item, idx) => (
                                          <li
                                            key={`${idx}-${item.slice(0, 16)}`}
                                            className="flex items-center gap-2.5 px-3 py-2 text-[12px]"
                                          >
                                            <span className="w-7 shrink-0 font-mono text-zinc-500 tabular-nums">
                                              {idx + 1}.
                                            </span>
                                            <span className="min-w-0 flex-1 truncate font-mono">
                                              {item}
                                            </span>
                                            <button
                                              type="button"
                                              aria-label={`Copy item ${idx + 1}`}
                                              onClick={() =>
                                                void handleCopyText(item, `Item ${idx + 1}`)
                                              }
                                              className={`inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border ${
                                                isDark
                                                  ? 'border-white/[0.1] text-zinc-300 hover:bg-white/[0.06]'
                                                  : 'border-zinc-200 text-zinc-600 hover:bg-zinc-100'
                                              }`}
                                            >
                                              <Copy className="h-3 w-3" />
                                            </button>
                                            <button
                                              type="button"
                                              disabled={removingQueueIdx === idx}
                                              aria-label={`Remove item ${idx + 1}`}
                                              onClick={() => void handleRemoveQueueItem(p, idx)}
                                              className={`inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border disabled:opacity-50 ${
                                                isDark
                                                  ? 'border-white/[0.1] text-red-400 hover:bg-red-950/30'
                                                  : 'border-zinc-200 text-red-600 hover:bg-red-50'
                                              }`}
                                            >
                                              {removingQueueIdx === idx ? (
                                                <Loader2 className="h-3 w-3 animate-spin" />
                                              ) : (
                                                <Trash2 className="h-3 w-3" />
                                              )}
                                            </button>
                                          </li>
                                        ))}
                                      </ul>
                                    )}
                                  </div>
                                )}

                                {editorTab === 'manual' && (
                                  hasQueuedDelivery ? (
                                    <div
                                      className={`rounded-xl border px-4 py-3 text-[13px] ${
                                        isDark
                                          ? 'border-amber-500/25 bg-amber-500/10 text-amber-200'
                                          : 'border-amber-200 bg-amber-50 text-amber-900'
                                      }`}
                                    >
                                      Stock for this product is currently synced to{' '}
                                      <strong className="font-mono tabular-nums">
                                        {targetDeliveryCount}
                                      </strong>{' '}
                                      queued delivery item{targetDeliveryCount === 1 ? '' : 's'}.
                                      Upload or remove delivery content to change stock, or clear
                                      the queue first to switch back to manual stock counts.
                                    </div>
                                  ) : (
                                    <form
                                      onSubmit={(e) => void handleSaveManualStock(e, p)}
                                      className="flex flex-wrap items-center justify-between gap-3"
                                    >
                                      <div className="flex flex-wrap items-center gap-2.5">
                                        <div
                                          className={`inline-flex items-center rounded-lg border p-0.5 text-[12px] ${
                                            isDark
                                              ? 'border-white/[0.1] bg-[#0f0f12]'
                                              : 'border-zinc-200 bg-white'
                                          }`}
                                        >
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setRestockMode('add');
                                              if (Number(restockAmount) < 1) setRestockAmount('10');
                                            }}
                                            className={`cursor-pointer rounded-md px-2.5 py-1 font-medium ${
                                              restockMode === 'add'
                                                ? isDark
                                                  ? 'bg-zinc-800 text-white'
                                                  : 'bg-zinc-900 text-white'
                                                : isDark
                                                  ? 'text-zinc-400 hover:text-white'
                                                  : 'text-zinc-600 hover:text-zinc-950'
                                            }`}
                                          >
                                            Add
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setRestockMode('set');
                                              setRestockAmount(String(currentTargetStock));
                                            }}
                                            className={`cursor-pointer rounded-md px-2.5 py-1 font-medium ${
                                              restockMode === 'set'
                                                ? isDark
                                                  ? 'bg-zinc-800 text-white'
                                                  : 'bg-zinc-900 text-white'
                                                : isDark
                                                  ? 'text-zinc-400 hover:text-white'
                                                  : 'text-zinc-600 hover:text-zinc-950'
                                            }`}
                                          >
                                            Set exact
                                          </button>
                                        </div>

                                        <input
                                          type="number"
                                          min={restockMode === 'add' ? 1 : 0}
                                          max={1000000}
                                          step={1}
                                          value={restockAmount}
                                          onChange={(e) => setRestockAmount(e.target.value)}
                                          aria-label={
                                            restockMode === 'add'
                                              ? 'Units to add'
                                              : 'New stock count'
                                          }
                                          className={`h-9 w-28 rounded-lg border px-2.5 font-mono text-[13px] tabular-nums focus:outline-none ${inputClass}`}
                                        />

                                        {restockMode === 'add' && (
                                          <div className="inline-flex items-center gap-1">
                                            {[1, 5, 10, 25, 50].map((preset) => (
                                              <button
                                                key={preset}
                                                type="button"
                                                onClick={() => setRestockAmount(String(preset))}
                                                className={`h-8 cursor-pointer rounded-lg border px-2 font-mono text-[11.5px] tabular-nums ${
                                                  isDark
                                                    ? 'border-white/[0.1] text-zinc-300 hover:bg-white/[0.06]'
                                                    : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100'
                                                }`}
                                              >
                                                +{preset}
                                              </button>
                                            ))}
                                          </div>
                                        )}

                                        {projectedManualStock !== null && (
                                          <span
                                            className={`text-[12.5px] tabular-nums ${
                                              isDark ? 'text-zinc-400' : 'text-zinc-600'
                                            }`}
                                          >
                                            Stock:{' '}
                                            <span className="font-mono">{currentTargetStock}</span>{' '}
                                            →{' '}
                                            <span
                                              className={`font-mono font-semibold ${
                                                isDark ? 'text-white' : 'text-zinc-950'
                                              }`}
                                            >
                                              {projectedManualStock}
                                            </span>
                                          </span>
                                        )}
                                      </div>

                                      <div className="inline-flex items-center gap-2">
                                        <button
                                          type="button"
                                          disabled={savingStock}
                                          onClick={() => setActiveProductId(null)}
                                          className={`h-9 cursor-pointer rounded-lg border px-3 text-[12.5px] font-medium ${
                                            isDark
                                              ? 'border-white/[0.12] text-zinc-300 hover:bg-white/[0.06]'
                                              : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100'
                                          }`}
                                        >
                                          Cancel
                                        </button>
                                        <button
                                          type="submit"
                                          disabled={savingStock}
                                          className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3.5 text-[12.5px] font-semibold disabled:opacity-50 ${
                                            isDark
                                              ? 'bg-zinc-100 text-zinc-950 hover:bg-white'
                                              : 'bg-zinc-900 text-white hover:bg-zinc-800'
                                          }`}
                                        >
                                          {savingStock && (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                          )}
                                          <span>Save stock</span>
                                        </button>
                                      </div>
                                    </form>
                                  )
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <>
          <form
            onSubmit={(e) => void handleCreateCoupon(e)}
            className={`space-y-3 rounded-2xl border p-5 ${cardClass}`}
          >
            <h2 className={`text-[16px] font-semibold ${isDark ? 'text-white' : 'text-zinc-950'}`}>
              Create checkout coupon
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <input
                type="text"
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                placeholder="CODE (e.g. SAVE10)"
                className={`h-10 rounded-xl border px-3 font-mono text-[13.5px] focus:outline-none ${inputClass}`}
              />
              <select
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value === 'fixed' ? 'fixed' : 'percent')}
                className={`h-10 rounded-xl border px-3 text-[13.5px] focus:outline-none ${inputClass}`}
              >
                <option value="percent">Percent (%)</option>
                <option value="fixed">Fixed ($)</option>
              </select>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
                placeholder="Discount value"
                className={`h-10 rounded-xl border px-3 font-mono text-[13.5px] tabular-nums focus:outline-none ${inputClass}`}
              />
              <input
                type="number"
                step="0.01"
                min="0"
                value={minSubtotal}
                onChange={(e) => setMinSubtotal(e.target.value)}
                placeholder="Min subtotal ($)"
                className={`h-10 rounded-xl border px-3 font-mono text-[13.5px] tabular-nums focus:outline-none ${inputClass}`}
              />
              <input
                type="number"
                step="1"
                min="0"
                value={maxUses}
                onChange={(e) => setMaxUses(e.target.value)}
                placeholder="Max uses (0 = ∞)"
                className={`h-10 rounded-xl border px-3 font-mono text-[13.5px] tabular-nums focus:outline-none ${inputClass}`}
              />
            </div>
            <button
              type="submit"
              disabled={creatingCoupon}
              className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-4 text-[13.5px] font-semibold disabled:opacity-50 ${
                isDark
                  ? 'bg-zinc-100 text-zinc-950 hover:bg-white'
                  : 'bg-zinc-900 text-white hover:bg-zinc-800'
              }`}
            >
              {creatingCoupon ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              <span>Create coupon</span>
            </button>
          </form>

          {coupons.length === 0 ? (
            <div
              className={`rounded-2xl border border-dashed px-6 py-12 text-center text-[14px] ${
                isDark ? 'border-white/[0.12] text-zinc-400' : 'border-zinc-300 text-zinc-600'
              }`}
            >
              No checkout coupons yet.
            </div>
          ) : (
            <div className={`overflow-x-auto rounded-2xl border ${cardClass}`}>
              <table className="w-full min-w-[600px] text-left text-[13.5px]">
                <thead
                  className={`border-b text-[12px] font-medium ${
                    isDark ? 'border-white/[0.08] text-zinc-400' : 'border-zinc-200 text-zinc-500'
                  }`}
                >
                  <tr>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Discount</th>
                    <th className="px-4 py-3 text-right">Min order</th>
                    <th className="px-4 py-3 text-right">Uses</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isDark ? 'divide-white/[0.06]' : 'divide-zinc-100'}`}>
                  {coupons.map((c) => {
                    const busy = busyId === c.id;
                    return (
                      <tr key={c.id}>
                        <td className="px-4 py-3 font-mono font-semibold">{c.code}</td>
                        <td className="px-4 py-3 font-mono tabular-nums">
                          {c.discountType === 'percent'
                            ? `${c.discountValue}%`
                            : `$${c.discountValue.toFixed(2)}`}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          ${c.minSubtotal.toFixed(2)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {c.usedCount}/{c.maxUses > 0 ? c.maxUses : '∞'}
                        </td>
                        <td
                          className={`px-4 py-3 font-medium ${
                            c.active
                              ? isDark
                                ? 'text-emerald-400'
                                : 'text-emerald-700'
                              : isDark
                                ? 'text-zinc-400'
                                : 'text-zinc-500'
                          }`}
                        >
                          {c.active ? 'Active' : 'Inactive'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleCoupon(c)}
                              className={`h-8 cursor-pointer rounded-lg border px-2.5 text-[12px] font-medium ${
                                isDark
                                  ? 'border-white/[0.12] text-zinc-200 hover:bg-white/[0.06]'
                                  : 'border-zinc-300 text-zinc-700 hover:bg-zinc-100'
                              }`}
                            >
                              {c.active ? 'Pause' : 'Activate'}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              aria-label={`Delete ${c.code}`}
                              onClick={() => void handleDeleteCoupon(c.id)}
                              className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border ${
                                isDark
                                  ? 'border-white/[0.12] text-red-400 hover:bg-red-950/30'
                                  : 'border-zinc-300 text-red-600 hover:bg-red-50'
                              }`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
