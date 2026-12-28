import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  Flame,
  Heart,
  Loader2,
  Minus,
  PackageOpen,
  Plus,
  Search,
  Share2,
  SlidersHorizontal,
  Star,
  X,
} from 'lucide-react';
import {
  fetchLogProductReviews,
  fetchLogProducts,
  purchaseLogProduct,
  submitLogProductReview,
  toggleLogFavorite,
  validateLogCoupon,
} from '../lib/api';
import { useTheme } from '../lib/theme';
import type {
  CouponValidationResult,
  LogCategorySummary,
  LogProductOption,
  LogProductRecord,
  LogReviewRecord,
  OrderRecord,
  UserProfile,
} from '../lib/types';
import { useToast } from './Toast';

interface BuyLogsPageProps {
  user: UserProfile;
  onUserChange: (user: UserProfile) => void;
  onOpenOrders?: () => void;
}

function formatUsd(amount: number): string {
  return `US$${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function getEffectiveOptions(product: LogProductRecord): LogProductOption[] {
  if (product.options && product.options.length > 0) {
    return product.options;
  }
  return [
    {
      id: `${product.id}-default`,
      label: product.name,
      price: product.price,
      stock: product.stock,
    },
  ];
}

function getProductMinPrice(product: LogProductRecord): number {
  const options = getEffectiveOptions(product);
  return options.reduce((min, opt) => (opt.price < min ? opt.price : min), options[0].price);
}

function getProductTotalStock(product: LogProductRecord): number {
  if (product.options && product.options.length > 0) {
    return product.options.reduce((sum, opt) => sum + opt.stock, 0);
  }
  return product.stock;
}

function getTagBadgeClasses(tag: string, isDark: boolean): string {
  const upper = tag.toUpperCase();
  if (upper === 'HOT' || upper === 'SALE' || upper === 'LIMITED') {
    return isDark
      ? 'border-red-500/70 bg-red-950/60 text-red-400'
      : 'border-red-300 bg-red-50 text-red-700';
  }
  if (upper === 'NEW' || upper === 'VERIFIED' || upper === 'FRESH') {
    return isDark
      ? 'border-emerald-500/70 bg-emerald-950/60 text-emerald-400'
      : 'border-emerald-300 bg-emerald-50 text-emerald-700';
  }
  return isDark
    ? 'border-emerald-600/60 bg-emerald-950/40 text-emerald-300'
    : 'border-zinc-300 bg-zinc-100 text-zinc-700';
}

export function BuyLogsPage({ user, onUserChange, onOpenOrders }: BuyLogsPageProps) {
  const { isDark } = useTheme();
  const [deliveredOrder, setDeliveredOrder] = useState<OrderRecord | null>(null);
  const toast = useToast();

  const [products, setProducts] = useState<LogProductRecord[]>([]);
  const [categories, setCategories] = useState<LogCategorySummary[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [totalCatalogCount, setTotalCatalogCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [groupIdFilter, setGroupIdFilter] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [filterOpen, setFilterOpen] = useState(false);

  const [activeProduct, setActiveProduct] = useState<LogProductRecord | null>(null);
  const [selectedOptionId, setSelectedOptionId] = useState<string>('');
  const [quantity, setQuantity] = useState(1);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<CouponValidationResult | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [purchasing, setPurchasing] = useState(false);

  const [reviews, setReviews] = useState<LogReviewRecord[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [canReview, setCanReview] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const filterPopoverRef = useRef<HTMLDivElement | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchLogProducts({
        q: searchQuery.trim() || undefined,
        groupId: groupIdFilter.trim() || undefined,
        category: selectedCategory !== 'ALL' ? selectedCategory : undefined,
      });
      setProducts(res.products);
      setCategories(res.categories);
      setFavoriteIds(res.favoriteIds);
      setTotalCatalogCount(res.totalCatalogCount);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load products.');
    } finally {
      setLoading(false);
    }
  }, [searchQuery, groupIdFilter, selectedCategory, toast]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadProducts();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadProducts]);

  // Close group filter popover on outside click or Escape
  useEffect(() => {
    if (!filterOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (filterPopoverRef.current && !filterPopoverRef.current.contains(event.target as Node)) {
        setFilterOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [filterOpen]);

  // Lock body scroll and support Escape when purchase modal is open
  useEffect(() => {
    if (!activeProduct) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActiveProduct(null);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeProduct]);

  const openPurchaseModal = async (product: LogProductRecord) => {
    const options = getEffectiveOptions(product);
    setActiveProduct(product);
    setSelectedOptionId(options[0].id);
    setQuantity(1);
    setCouponInput('');
    setAppliedCoupon(null);
    setCouponError(null);
    setReviews([]);
    setCanReview(false);
    setReviewRating(5);
    setReviewComment('');

    setLoadingReviews(true);
    try {
      const res = await fetchLogProductReviews(product.id);
      setReviews(res.reviews);
      setCanReview(res.canReview);
    } catch {
      setReviews([]);
      setCanReview(false);
    } finally {
      setLoadingReviews(false);
    }
  };

  const activeOption = useMemo(() => {
    if (!activeProduct) return null;
    const options = getEffectiveOptions(activeProduct);
    return options.find((opt) => opt.id === selectedOptionId) ?? options[0];
  }, [activeProduct, selectedOptionId]);

  const maxQuantity = activeOption ? Math.max(0, activeOption.stock) : 0;
  const unitPrice = activeOption ? activeOption.price : 0;
  const subtotal = Number((unitPrice * quantity).toFixed(2));
  const discountAmount = appliedCoupon
    ? appliedCoupon.discountType === 'percent'
      ? Number(Math.min(subtotal, subtotal * (appliedCoupon.discountValue / 100)).toFixed(2))
      : Number(Math.min(subtotal, appliedCoupon.discountValue).toFixed(2))
    : 0;
  const finalTotal = Number(Math.max(0, subtotal - discountAmount).toFixed(2));

  const handleQuantityChange = (nextQty: number) => {
    if (maxQuantity <= 0) {
      setQuantity(1);
      return;
    }
    const clamped = Math.min(maxQuantity, Math.max(1, Math.floor(nextQty)));
    setQuantity(clamped);
  };

  const handleToggleFavorite = async (productId: string) => {
    try {
      const res = await toggleLogFavorite(productId);
      setFavoriteIds(res.favoriteIds);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update favorite.');
    }
  };

  const handleApplyCoupon = async () => {
    const trimmed = couponInput.trim().toUpperCase();
    if (!trimmed) {
      setCouponError('Enter a coupon code.');
      return;
    }
    setApplyingCoupon(true);
    setCouponError(null);
    try {
      const result = await validateLogCoupon(trimmed, subtotal);
      setAppliedCoupon(result);
      toast.success(`Coupon ${result.code} applied.`);
    } catch (err) {
      setAppliedCoupon(null);
      setCouponError(err instanceof Error ? err.message : 'Invalid coupon code.');
    } finally {
      setApplyingCoupon(false);
    }
  };

  const handleClearCoupon = () => {
    setAppliedCoupon(null);
    setCouponInput('');
    setCouponError(null);
  };

  const handleShareProduct = async (product: LogProductRecord) => {
    const shareText = `${product.name}${product.groupId ? ` (Group: ${product.groupId})` : ''}`;
    try {
      await navigator.clipboard.writeText(shareText);
      toast.success('Product details copied to clipboard.');
    } catch {
      toast.error('Unable to copy to clipboard.');
    }
  };

  const handlePurchase = async () => {
    if (!activeProduct || !activeOption) return;
    if (activeOption.stock < quantity) {
      toast.error('Not enough stock available for this quantity.');
      return;
    }
    if (user.balance < finalTotal) {
      toast.error(`Insufficient balance (${formatUsd(user.balance)}). Add funds first.`);
      return;
    }

    setPurchasing(true);
    try {
      const res = await purchaseLogProduct({
        productId: activeProduct.id,
        optionId: activeProduct.options.length > 0 ? activeOption.id : undefined,
        quantity,
        couponCode: appliedCoupon?.code,
      });
      onUserChange(res.user);
      toast.success(`Purchased ${quantity}× ${res.order.itemName}.`);
      setActiveProduct(null);
      if (res.order.deliveredItems && res.order.deliveredItems.length > 0) {
        setDeliveredOrder(res.order);
      }
      void loadProducts();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Purchase failed.');
    } finally {
      setPurchasing(false);
    }
  };

  const handleSubmitReview = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeProduct) return;
    const trimmed = reviewComment.trim();
    if (trimmed.length < 3) {
      toast.error('Please write a brief review.');
      return;
    }
    setSubmittingReview(true);
    try {
      const res = await submitLogProductReview(activeProduct.id, {
        rating: reviewRating,
        comment: trimmed,
      });
      setReviews((prev) => [res.review, ...prev]);
      setCanReview(false);
      setReviewComment('');
      toast.success('Review submitted.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not submit review.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const hasActiveFilters =
    searchQuery.trim().length > 0 || groupIdFilter.trim().length > 0 || selectedCategory !== 'ALL';

  const clearFilters = () => {
    setSearchQuery('');
    setGroupIdFilter('');
    setSelectedCategory('ALL');
    setFilterOpen(false);
  };

  const favSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const categoryChips = useMemo(
    () => [{ name: 'ALL', imageUrl: null as string | null }, ...categories],
    [categories]
  );

  return (
    <div className="animate-pcc-fade space-y-5">
      {/* Search & Group Filter Row */}
      <div className="relative" ref={filterPopoverRef}>
        <div className="flex items-center gap-2.5">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-zinc-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search for a product"
              aria-label="Search for a product"
              className={`h-12 w-full rounded-xl border pl-10 pr-4 text-[14.5px] placeholder-zinc-500 transition-colors focus:outline-none ${
                isDark
                  ? 'border-white/[0.1] bg-[#0e0e11] text-white focus:border-white/30'
                  : 'border-zinc-300 bg-white text-zinc-950 focus:border-zinc-500'
              }`}
            />
          </div>

          <button
            type="button"
            onClick={() => setFilterOpen((prev) => !prev)}
            aria-label="Filter by product group"
            aria-expanded={filterOpen}
            className={`relative flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors ${
              filterOpen || groupIdFilter.trim().length > 0
                ? isDark
                  ? 'border-white/40 bg-[#1c1c20] text-white'
                  : 'border-zinc-900 bg-zinc-900 text-white'
                : isDark
                  ? 'border-white/[0.1] bg-[#0e0e11] text-zinc-200 hover:border-white/25 hover:text-white'
                  : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-400 hover:text-zinc-950'
            }`}
          >
            <SlidersHorizontal className="h-4.5 w-4.5" strokeWidth={1.75} />
            {groupIdFilter.trim().length > 0 && (
              <span
                className="absolute right-2 top-2 h-2 w-2 rounded-full bg-red-500"
                aria-hidden="true"
              />
            )}
          </button>
        </div>

        {/* Exact Product Group Popover */}
        {filterOpen && (
          <div
            className={`animate-pcc-fade absolute right-0 top-[56px] z-30 w-full max-w-[340px] rounded-2xl border p-4 shadow-2xl ${
              isDark
                ? 'border-white/[0.12] bg-[#141416] text-zinc-100'
                : 'border-zinc-200 bg-white text-zinc-900'
            }`}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <label
                htmlFor="log-group-id-filter"
                className={`text-[13.5px] font-medium ${
                  isDark ? 'text-zinc-200' : 'text-zinc-800'
                }`}
              >
                Product group (exact)
              </label>
              {groupIdFilter.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => setGroupIdFilter('')}
                  className={`cursor-pointer text-[12px] font-medium transition-colors ${
                    isDark ? 'text-zinc-400 hover:text-white' : 'text-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  Clear
                </button>
              )}
            </div>
            <input
              id="log-group-id-filter"
              type="text"
              value={groupIdFilter}
              onChange={(e) => setGroupIdFilter(e.target.value)}
              placeholder="Group id"
              className={`h-11 w-full rounded-xl border px-3.5 text-[14px] placeholder-zinc-500 transition-colors focus:outline-none ${
                isDark
                  ? 'border-white/[0.12] bg-[#0e0e10] text-white focus:border-white/35'
                  : 'border-zinc-300 bg-zinc-50 text-zinc-950 focus:border-zinc-500'
              }`}
            />
          </div>
        )}
      </div>

      {/* Category Filter Chips (dynamically derived from real products, always starts with ALL) */}
      <div className="flex flex-wrap items-center gap-2.5">
        {categoryChips.map((chip) => {
          const isSelected = selectedCategory === chip.name;
          const letter = chip.name.slice(0, 1).toUpperCase();
          return (
            <button
              key={chip.name}
              type="button"
              onClick={() => setSelectedCategory(chip.name)}
              className={`inline-flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left text-[13px] font-medium tracking-[0.02em] transition-colors ${
                isSelected
                  ? isDark
                    ? 'border-white/70 bg-[#27272a] text-white'
                    : 'border-zinc-900 bg-zinc-900 text-white'
                  : isDark
                    ? 'border-white/[0.08] bg-[#141416] text-zinc-300 hover:border-white/20 hover:text-white'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:text-zinc-950'
              }`}
            >
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-md text-[12px] font-semibold ${
                  isSelected
                    ? isDark
                      ? 'bg-black text-white'
                      : 'bg-white/15 text-white'
                    : isDark
                      ? 'bg-[#202024] text-zinc-300'
                      : 'bg-zinc-100 text-zinc-700'
                }`}
              >
                {chip.imageUrl ? (
                  <img
                    src={chip.imageUrl}
                    alt=""
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  letter
                )}
              </span>
              <span className="max-w-[96px] truncate pr-1">{chip.name}</span>
            </button>
          );
        })}
      </div>

      {/* Product Grid or Clean Empty State */}
      {loading ? (
        <div className="flex min-h-[280px] items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-zinc-400" aria-label="Loading products" />
        </div>
      ) : products.length === 0 ? (
        <div
          className={`flex min-h-[300px] flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-14 text-center transition-colors ${
            isDark
              ? 'border-zinc-800/90 bg-[#0d0d10]/70'
              : 'border-zinc-300 bg-white'
          }`}
        >
          <div
            className={`mb-4 flex h-12 w-12 items-center justify-center rounded-xl border ${
              isDark
                ? 'border-white/[0.08] bg-[#17171a] text-zinc-400'
                : 'border-zinc-200 bg-zinc-50 text-zinc-500'
            }`}
          >
            <PackageOpen className="h-6 w-6" strokeWidth={1.6} />
          </div>
          <h2
            className={`text-[18px] font-semibold tracking-tight ${
              isDark ? 'text-white' : 'text-zinc-950'
            }`}
          >
            {totalCatalogCount === 0 ? 'No products available yet' : 'No matching products'}
          </h2>
          <p className={`mt-2 max-w-sm text-[13.5px] ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
            {totalCatalogCount === 0
              ? 'Products added by admins will appear here once the admin panel is set up.'
              : 'Try adjusting your search query, product group filter, or category selection.'}
          </p>
          {hasActiveFilters && totalCatalogCount > 0 && (
            <button
              type="button"
              onClick={clearFilters}
              className={`mt-5 cursor-pointer rounded-xl border px-4 py-2 text-[13px] font-medium transition-colors ${
                isDark
                  ? 'border-white/[0.14] bg-[#1a1a1d] text-white hover:border-white/30'
                  : 'border-zinc-300 bg-zinc-100 text-zinc-900 hover:bg-zinc-200'
              }`}
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3.5 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {products.map((product) => {
            const minPrice = getProductMinPrice(product);
            const totalStock = getProductTotalStock(product);
            const optionCount = product.options?.length ?? 0;
            const isHot = product.isHot || product.tags.some((t) => t.toUpperCase() === 'HOT');
            const isFav = favSet.has(product.id);
            const monogram = product.name.trim().slice(0, 1).toUpperCase() || 'P';

            return (
              <article
                key={product.id}
                className={`flex flex-col overflow-hidden rounded-2xl border transition-colors ${
                  isDark
                    ? 'border-white/[0.08] bg-[#141416] hover:border-white/[0.18]'
                    : 'border-zinc-200 bg-white hover:border-zinc-300'
                }`}
              >
                {/* Product Media Area */}
                <div
                  className={`relative flex h-[126px] items-center justify-center overflow-hidden sm:h-[144px] ${
                    isDark ? 'bg-[#08080a]' : 'bg-zinc-100'
                  }`}
                >
                  {product.imageUrl ? (
                    <img
                      src={product.imageUrl}
                      alt={product.name}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <span
                      className={`select-none font-display text-[44px] font-bold ${
                        isDark ? 'text-zinc-700/80' : 'text-zinc-300'
                      }`}
                    >
                      {monogram}
                    </span>
                  )}

                  {/* Top-left Favorite Toggle */}
                  <button
                    type="button"
                    onClick={() => void handleToggleFavorite(product.id)}
                    aria-label={isFav ? `Remove ${product.name} from favorites` : `Save ${product.name} to favorites`}
                    className={`absolute left-2.5 top-2.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full backdrop-blur-xs transition-colors ${
                      product.imageUrl
                        ? 'bg-black/60 text-white hover:bg-black/80'
                        : isDark
                          ? 'bg-transparent text-zinc-200 hover:bg-white/10'
                          : 'bg-white/80 text-zinc-700 hover:bg-white'
                    }`}
                  >
                    <Heart
                      className={`h-4 w-4 ${isFav ? 'fill-red-500 text-red-500' : ''}`}
                      strokeWidth={1.85}
                    />
                  </button>

                  {/* Top-right HOT Badge */}
                  {isHot && (
                    <div className="pointer-events-none absolute right-2.5 top-2.5 inline-flex items-center gap-1">
                      <Flame className="h-4.5 w-4.5 fill-amber-400 text-orange-500" />
                      <span className="rounded bg-red-600 px-2 py-0.5 text-[10px] font-bold tracking-[0.06em] text-white uppercase shadow-xs">
                        HOT
                      </span>
                    </div>
                  )}
                </div>

                {/* Product Body */}
                <div className="flex flex-1 flex-col p-3.5 sm:p-4">
                  <h3
                    className={`line-clamp-2 text-[14.5px] font-semibold leading-snug sm:text-[15.5px] ${
                      isDark ? 'text-white' : 'text-zinc-950'
                    }`}
                  >
                    {product.name}
                  </h3>

                  <p
                    className={`mt-1.5 line-clamp-2 text-[12.5px] leading-relaxed ${
                      isDark ? 'text-zinc-400' : 'text-zinc-500'
                    }`}
                  >
                    {optionCount > 1
                      ? `${optionCount} options · choose in product details`
                      : product.subtitle || product.groupName || ''}
                  </p>

                  <div className="mt-auto pt-4">
                    <div
                      className={`mb-2.5 text-right text-[14.5px] font-semibold tabular-nums ${
                        isDark ? 'text-white' : 'text-zinc-950'
                      }`}
                    >
                      From ${minPrice.toFixed(2)}
                    </div>

                    <button
                      type="button"
                      onClick={() => void openPurchaseModal(product)}
                      disabled={totalStock <= 0}
                      className={`h-10 w-full cursor-pointer rounded-xl text-[12.5px] font-semibold tracking-[0.05em] uppercase transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        isDark
                          ? 'bg-white text-zinc-950 hover:bg-zinc-200'
                          : 'bg-zinc-950 text-white hover:bg-zinc-800'
                      }`}
                    >
                      {totalStock > 0 ? 'BUY NOW' : 'OUT OF STOCK'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Purchase Modal */}
      {activeProduct && activeOption && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={() => setActiveProduct(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="purchase-modal-title"
        >
          <div
            className={`animate-pcc-fade flex max-h-[88vh] w-full max-w-[440px] flex-col overflow-hidden rounded-2xl border shadow-2xl ${
              isDark
                ? 'border-white/[0.12] bg-[#161618] text-zinc-100'
                : 'border-zinc-200 bg-white text-zinc-900'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              className={`relative shrink-0 border-b px-5 pb-4 pt-5 text-center ${
                isDark ? 'border-white/[0.08]' : 'border-zinc-200'
              }`}
            >
              <div className="absolute right-3.5 top-3.5 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void handleShareProduct(activeProduct)}
                  aria-label="Share product"
                  className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition-colors ${
                    isDark
                      ? 'text-zinc-400 hover:bg-white/10 hover:text-white'
                      : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900'
                  }`}
                >
                  <Share2 className="h-4 w-4" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveProduct(null)}
                  aria-label="Close purchase modal"
                  className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition-colors ${
                    isDark
                      ? 'text-zinc-400 hover:bg-white/10 hover:text-white'
                      : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900'
                  }`}
                >
                  <X className="h-4.5 w-4.5" strokeWidth={1.75} />
                </button>
              </div>

              <h2
                id="purchase-modal-title"
                className={`text-[18px] font-semibold tracking-tight ${
                  isDark ? 'text-white' : 'text-zinc-950'
                }`}
              >
                Purchase
              </h2>
              <p
                className={`mx-auto mt-1.5 max-w-[300px] text-[13.5px] leading-snug ${
                  isDark ? 'text-zinc-400' : 'text-zinc-500'
                }`}
              >
                {activeProduct.groupName
                  ? `${activeProduct.name} - ${activeProduct.groupName}`
                  : activeProduct.subtitle
                    ? `${activeProduct.name} - ${activeProduct.subtitle}`
                    : activeProduct.name}
              </p>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
              {/* About This Product */}
              <div
                className={`rounded-xl border p-4 ${
                  isDark ? 'border-white/[0.1] bg-[#121214]' : 'border-zinc-200 bg-zinc-50'
                }`}
              >
                <div className="text-[11px] font-medium tracking-[0.08em] text-zinc-500 uppercase">
                  About this product
                </div>
                <p
                  className={`mt-2 text-[14px] leading-relaxed ${
                    isDark ? 'text-zinc-100' : 'text-zinc-800'
                  }`}
                >
                  {activeProduct.description || 'No description provided for this product.'}
                </p>
              </div>

              {/* Tags */}
              {activeProduct.tags.length > 0 && (
                <div>
                  <div className="mb-2.5 text-[11px] font-medium tracking-[0.08em] text-zinc-500 uppercase">
                    Tags
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {activeProduct.tags.map((tag) => (
                      <span
                        key={tag}
                        className={`rounded-full border px-3 py-1 text-[11px] font-semibold tracking-[0.05em] uppercase ${getTagBadgeClasses(
                          tag,
                          isDark
                        )}`}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Variant Options */}
              {activeProduct.options.length > 1 && (
                <div>
                  <div className="mb-2.5 text-[11px] font-medium tracking-[0.08em] text-zinc-500 uppercase">
                    Options
                  </div>
                  <div className="space-y-2">
                    {activeProduct.options.map((opt) => {
                      const selected = opt.id === activeOption.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setSelectedOptionId(opt.id);
                            setQuantity(1);
                          }}
                          className={`flex w-full cursor-pointer items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-[13.5px] transition-colors ${
                            selected
                              ? isDark
                                ? 'border-white/60 bg-white/[0.08] text-white'
                                : 'border-zinc-900 bg-zinc-900 text-white'
                              : isDark
                                ? 'border-white/[0.1] bg-[#121214] text-zinc-300 hover:border-white/25'
                                : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300'
                          }`}
                        >
                          <div className="min-w-0 pr-2">
                            <div className="truncate font-medium">{opt.label}</div>
                            <div
                              className={`text-[11.5px] ${
                                selected
                                  ? isDark
                                    ? 'text-zinc-300'
                                    : 'text-zinc-300'
                                  : 'text-zinc-500'
                              }`}
                            >
                              {opt.stock > 0 ? `${opt.stock} in stock` : 'Out of stock'}
                            </div>
                          </div>
                          <span className="shrink-0 font-mono text-[13px] font-semibold tabular-nums">
                            ${opt.price.toFixed(2)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quantity Stepper & Price Box */}
              <div>
                <div className="mb-2.5 text-[11px] font-medium tracking-[0.08em] text-zinc-500 uppercase">
                  Quantity
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleQuantityChange(quantity - 1)}
                    disabled={quantity <= 1 || maxQuantity <= 0}
                    aria-label="Decrease quantity"
                    className={`flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                      isDark
                        ? 'border-white/[0.12] bg-[#1b1b1e] text-zinc-200 hover:border-white/25 hover:text-white'
                        : 'border-zinc-300 bg-zinc-100 text-zinc-800 hover:bg-zinc-200'
                    }`}
                  >
                    <Minus className="h-4 w-4" strokeWidth={2} />
                  </button>

                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, maxQuantity)}
                    value={quantity}
                    onChange={(e) => handleQuantityChange(Number(e.target.value) || 1)}
                    aria-label="Quantity"
                    className={`h-11 w-full rounded-xl border text-center text-[15px] font-semibold tabular-nums focus:outline-none ${
                      isDark
                        ? 'border-white/[0.12] bg-[#1b1b1e] text-white focus:border-white/35'
                        : 'border-zinc-300 bg-white text-zinc-950 focus:border-zinc-500'
                    }`}
                  />

                  <button
                    type="button"
                    onClick={() => handleQuantityChange(quantity + 1)}
                    disabled={quantity >= maxQuantity || maxQuantity <= 0}
                    aria-label="Increase quantity"
                    className={`flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                      isDark
                        ? 'border-white/[0.12] bg-[#1b1b1e] text-zinc-200 hover:border-white/25 hover:text-white'
                        : 'border-zinc-300 bg-zinc-100 text-zinc-800 hover:bg-zinc-200'
                    }`}
                  >
                    <Plus className="h-4 w-4" strokeWidth={2} />
                  </button>
                </div>

                {/* Price Readout Box */}
                <div
                  className={`mt-3 flex h-12 w-full items-center justify-center rounded-xl border text-[16px] font-semibold tabular-nums ${
                    isDark
                      ? 'border-white/[0.12] bg-[#1b1b1e] text-white'
                      : 'border-zinc-300 bg-zinc-50 text-zinc-950'
                  }`}
                >
                  {formatUsd(finalTotal)}
                </div>

                <p className={`mt-2 text-[12.5px] ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
                  {maxQuantity > 0
                    ? `Up to ${maxQuantity} in stock · $${unitPrice.toFixed(2)} per line`
                    : 'Currently out of stock'}
                  {appliedCoupon && discountAmount > 0 && (
                    <span className="ml-1.5 text-emerald-400">
                      (Saved {formatUsd(discountAmount)})
                    </span>
                  )}
                </p>
              </div>

              {/* Coupon Code */}
              <div>
                <label
                  htmlFor="log-coupon-input"
                  className="mb-2 block text-[11px] font-medium tracking-[0.08em] text-zinc-500 uppercase"
                >
                  Coupon code (optional)
                </label>
                <div className="flex items-center gap-2.5">
                  <input
                    id="log-coupon-input"
                    type="text"
                    value={couponInput}
                    onChange={(e) => {
                      setCouponInput(e.target.value.toUpperCase());
                      if (couponError) setCouponError(null);
                    }}
                    placeholder="ENTER CODE"
                    disabled={Boolean(appliedCoupon)}
                    className={`h-11 flex-1 rounded-xl border px-3.5 text-[14px] uppercase tracking-[0.04em] placeholder-zinc-500 focus:outline-none disabled:opacity-60 ${
                      isDark
                        ? 'border-white/[0.12] bg-[#1b1b1e] text-white focus:border-white/35'
                        : 'border-zinc-300 bg-white text-zinc-950 focus:border-zinc-500'
                    }`}
                  />
                  {appliedCoupon ? (
                    <button
                      type="button"
                      onClick={handleClearCoupon}
                      className={`h-11 shrink-0 cursor-pointer rounded-xl border px-4 text-[13.5px] font-medium transition-colors ${
                        isDark
                          ? 'border-red-500/40 bg-red-950/40 text-red-300 hover:bg-red-950/70'
                          : 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                      }`}
                    >
                      Remove
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleApplyCoupon()}
                      disabled={applyingCoupon || couponInput.trim().length === 0}
                      className={`h-11 shrink-0 cursor-pointer rounded-xl border px-4 text-[13.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        isDark
                          ? 'border-white/[0.12] bg-[#222226] text-zinc-200 hover:border-white/25 hover:text-white'
                          : 'border-zinc-300 bg-zinc-100 text-zinc-800 hover:bg-zinc-200'
                      }`}
                    >
                      {applyingCoupon ? 'Checking...' : 'Apply'}
                    </button>
                  )}
                </div>
                {couponError && (
                  <p className="mt-1.5 text-[12px] text-red-400">{couponError}</p>
                )}
              </div>

              {/* Customer Reviews */}
              <div className={`border-t pt-4 ${isDark ? 'border-white/[0.08]' : 'border-zinc-200'}`}>
                <h3
                  className={`text-[15px] font-semibold ${
                    isDark ? 'text-white' : 'text-zinc-950'
                  }`}
                >
                  Customer reviews
                </h3>

                {loadingReviews ? (
                  <p className="mt-2.5 text-[13px] text-zinc-500">Loading reviews...</p>
                ) : reviews.length === 0 ? (
                  <p className="mt-2.5 text-[13.5px] text-zinc-500">No reviews yet.</p>
                ) : (
                  <ul className="mt-3 space-y-3">
                    {reviews.map((review) => (
                      <li
                        key={review.id}
                        className={`rounded-xl border p-3 ${
                          isDark
                            ? 'border-white/[0.08] bg-[#121214]'
                            : 'border-zinc-200 bg-zinc-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[13px] font-semibold ${
                              isDark ? 'text-white' : 'text-zinc-900'
                            }`}
                          >
                            {review.username}
                          </span>
                          <div className="flex items-center gap-0.5 text-amber-400">
                            {Array.from({ length: 5 }).map((_, idx) => (
                              <Star
                                key={idx}
                                className={`h-3.5 w-3.5 ${
                                  idx < review.rating ? 'fill-amber-400' : 'text-zinc-600'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                        <p
                          className={`mt-1.5 text-[13px] leading-relaxed ${
                            isDark ? 'text-zinc-300' : 'text-zinc-700'
                          }`}
                        >
                          {review.comment}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}

                {canReview && (
                  <form onSubmit={(e) => void handleSubmitReview(e)} className="mt-4 space-y-2.5">
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setReviewRating(star)}
                          aria-label={`Rate ${star} out of 5`}
                          className="cursor-pointer p-0.5"
                        >
                          <Star
                            className={`h-4.5 w-4.5 ${
                              star <= reviewRating
                                ? 'fill-amber-400 text-amber-400'
                                : isDark
                                  ? 'text-zinc-600'
                                  : 'text-zinc-300'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                    <textarea
                      rows={2}
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Write a review..."
                      className={`w-full rounded-xl border px-3 py-2 text-[13px] placeholder-zinc-500 focus:outline-none ${
                        isDark
                          ? 'border-white/[0.12] bg-[#1b1b1e] text-white focus:border-white/30'
                          : 'border-zinc-300 bg-white text-zinc-900 focus:border-zinc-500'
                      }`}
                    />
                    <button
                      type="submit"
                      disabled={submittingReview}
                      className={`cursor-pointer rounded-lg border px-3 py-1.5 text-[12.5px] font-medium transition-colors disabled:opacity-50 ${
                        isDark
                          ? 'border-white/[0.14] bg-[#222226] text-white hover:bg-[#2a2a2f]'
                          : 'border-zinc-300 bg-zinc-100 text-zinc-900 hover:bg-zinc-200'
                      }`}
                    >
                      {submittingReview ? 'Submitting...' : 'Post review'}
                    </button>
                  </form>
                )}
              </div>
            </div>

            {/* Sticky Modal Footer */}
            <div
              className={`shrink-0 space-y-2.5 border-t p-4 ${
                isDark ? 'border-white/[0.08] bg-[#161618]' : 'border-zinc-200 bg-white'
              }`}
            >
              <button
                type="button"
                onClick={() => void handlePurchase()}
                disabled={purchasing || maxQuantity <= 0}
                className={`h-11 w-full cursor-pointer rounded-xl text-[14px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  isDark
                    ? 'bg-white text-zinc-950 hover:bg-zinc-200'
                    : 'bg-zinc-950 text-white hover:bg-zinc-800'
                }`}
              >
                {purchasing ? 'Processing...' : `Purchase · ${formatUsd(finalTotal)}`}
              </button>
              <button
                type="button"
                onClick={() => setActiveProduct(null)}
                className={`h-11 w-full cursor-pointer rounded-xl border text-[14px] font-medium transition-colors ${
                  isDark
                    ? 'border-white/[0.12] bg-[#222226] text-zinc-100 hover:border-white/25 hover:bg-[#2a2a2f]'
                    : 'border-zinc-300 bg-zinc-100 text-zinc-900 hover:bg-zinc-200'
                }`}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {deliveredOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delivered order content"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={() => setDeliveredOrder(null)}
        >
          <div
            className={`w-full max-w-lg rounded-2xl border p-5 shadow-2xl ${
              isDark ? 'border-white/[0.12] bg-[#161618] text-white' : 'border-zinc-200 bg-white text-zinc-950'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[17px] font-semibold">Order delivered</h2>
                <p className="mt-0.5 text-[13px] text-zinc-500">
                  {deliveredOrder.quantity}× {deliveredOrder.itemName} · #
                  {deliveredOrder.id.slice(0, 8).toUpperCase()}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setDeliveredOrder(null)}
                className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border ${
                  isDark
                    ? 'border-white/[0.12] text-zinc-300 hover:bg-white/[0.06]'
                    : 'border-zinc-200 text-zinc-600 hover:bg-zinc-100'
                }`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <pre
              className={`mt-4 max-h-64 overflow-auto rounded-xl border p-3 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap break-all ${
                isDark
                  ? 'border-white/[0.1] bg-[#0f0f12] text-zinc-100'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-900'
              }`}
            >
              {(deliveredOrder.deliveredItems ?? []).join('\n')}
            </pre>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard
                      .writeText((deliveredOrder.deliveredItems ?? []).join('\n'))
                      .then(() => toast.success('Delivery content copied.'))
                      .catch(() => toast.error('Unable to copy to clipboard.'));
                  }}
                  className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-[12.5px] font-medium ${
                    isDark
                      ? 'border-white/[0.12] text-zinc-200 hover:bg-white/[0.06]'
                      : 'border-zinc-300 text-zinc-800 hover:bg-zinc-100'
                  }`}
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy all</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob(
                      [(deliveredOrder.deliveredItems ?? []).join('\n')],
                      { type: 'text/plain;charset=utf-8' }
                    );
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement('a');
                    link.href = url;
                    link.download = `order-${deliveredOrder.id.slice(0, 8).toLowerCase()}.txt`;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                    URL.revokeObjectURL(url);
                  }}
                  className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-[12.5px] font-medium ${
                    isDark
                      ? 'border-white/[0.12] text-zinc-200 hover:bg-white/[0.06]'
                      : 'border-zinc-300 text-zinc-800 hover:bg-zinc-100'
                  }`}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download .txt</span>
                </button>
              </div>
              {onOpenOrders ? (
                <button
                  type="button"
                  onClick={() => {
                    setDeliveredOrder(null);
                    onOpenOrders();
                  }}
                  className={`inline-flex h-9 cursor-pointer items-center rounded-lg px-3.5 text-[12.5px] font-semibold ${
                    isDark
                      ? 'bg-white text-zinc-950 hover:bg-zinc-200'
                      : 'bg-zinc-950 text-white hover:bg-zinc-800'
                  }`}
                >
                  Open Log Orders
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setDeliveredOrder(null)}
                  className={`inline-flex h-9 cursor-pointer items-center rounded-lg px-3.5 text-[12.5px] font-semibold ${
                    isDark
                      ? 'bg-white text-zinc-950 hover:bg-zinc-200'
                      : 'bg-zinc-950 text-white hover:bg-zinc-800'
                  }`}
                >
                  Done
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
