import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { WorkCard } from '@/components/Works/WorkCard';
import { fetchWorks, toggleWorkFavorite, type Work, type WorkListResult, type WorkSort } from '@/api/works';
import { useAuthStore, useUIStore } from '@/stores';
import './Gallery.css';

const PAGE_SIZE = 12;

type SortKey = WorkSort | 'newest';
type Counts = { total: number; favorite: number; reference: number };

const EMPTY_COUNTS: Counts = { total: 0, favorite: 0, reference: 0 };

/** 只统计当前这一页：库里有多少作品是另一回事，这里要做的是"眼前这版面的热度" */
function countPage(works: Work[]): Counts {
  return works.reduce<Counts>(
    (
      acc,
      work
    ) => ({
      total: acc.total + 1,
      favorite: acc.favorite + (work.favoriteCount || 0),
      reference: acc.reference + (work.referenceCount || 0),
    }),
    { ...EMPTY_COUNTS },
  );
}

function SkeletonCard() {
  return (
    <div
      className="work-skeleton"
      aria-hidden="true"
    >
      <div className="work-skeleton__stage" />
      <div className="work-skeleton__line" />
      <div className="work-skeleton__line work-skeleton__line--short" />
    </div>
  );
}

function Gallery() {
  const token = useAuthStore((s) => s.token);
  const showToast = useUIStore((s) => s.showToast);

  const [sort, setSort] = useState<SortKey>('newest');
  const [searchParams, setSearchParams] = useSearchParams();
  // 支持从作品详情页点标签跳过来：/gallery?q=标签
  const q = searchParams.get('q') ?? '';
  const [pagination, setPagination] = useState({ query: q, page: 1 });
  // 新关键词从第一页开始，避免先用旧页码请求一次。
  const page = pagination.query === q ? pagination.page : 1;
  const [showPreview, setShowPreview] = useState(true);

  const [data, setData] = useState<WorkListResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [pageCounts, setPageCounts] = useState<Counts>(EMPTY_COUNTS);
  const [reloadNonce, setReloadNonce] = useState(0);

  const resultsRef = useRef<HTMLDivElement | null>(null);
  const effectiveSort: WorkSort = sort === 'newest' ? 'latest' : sort;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFailed(false);

    fetchWorks({ scope: 'public', sort: effectiveSort, q: q.trim() || undefined, page, pageSize: PAGE_SIZE })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setPageCounts(countPage(res.works || []));
      })
      .catch(() => {
        if (cancelled) return;
        setData(null);
        setFailed(true);
        showToast('error', '作品列表加载失败');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [effectiveSort, q, page, reloadNonce, showToast]);

  const works = data?.works ?? [];
  // 收藏变更后重新拉取当前排序的数据。
  const [favoriteToggles, setFavoriteToggles] = useState(0);

  useEffect(() => {
    if (favoriteToggles === 0) return;
    // 收藏数变了，重新拉一次让排序/计数与后端一致（静默，不闪加载态）
    fetchWorks({ scope: 'public', sort: effectiveSort, q: q.trim() || undefined, page, pageSize: PAGE_SIZE })
      .then((res) => {
        setData(res);
        setPageCounts(countPage(res.works || []));
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [favoriteToggles]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  const handleSort = (next: SortKey) => {
    setSort(next);
    setPagination({ query: q, page: 1 });
  };

  const handleSearch = useCallback((value: string) => {
    const query = value.trim();
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (query) next.set('q', query);
      else next.delete('q');
      return next;
    });
    setPagination({ query, page: 1 });
  }, [setSearchParams]);

  const handleToggleFavorite = useCallback(
    async (work: Work) => {
      if (!token) {
        showToast('info', '登录后即可收藏作品');
        return;
      }

      const nextFavorited = !work.favorited;
      // 先更新星标和收藏数，失败时恢复。
      setData((prev) =>
        prev
          ? {
            ...prev,
            works: prev.works.map((item) =>
              item.id === work.id
                ? {
                  ...item,
                  favorited: nextFavorited,
                  favoriteCount: Math.max(0, item.favoriteCount + (nextFavorited ? 1 : -1)),
                }
                : item,
            ),
          }
          : prev,
      );

      try {
        const res = await toggleWorkFavorite(work.id, nextFavorited);
        setData((prev) =>
          prev
            ? {
              ...prev,
              works: prev.works.map((item) =>
                item.id === work.id
                  ? { ...item, favorited: res.favorited, favoriteCount: res.favoriteCount }
                  : item,
              ),
            }
            : prev,
        );
        showToast('success', res.favorited ? '已收藏' : '已取消收藏');
        setFavoriteToggles((n) => n + 1);
      } catch {
        setData((prev) =>
          prev
            ? { ...prev, works: prev.works.map((item) => (item.id === work.id ? work : item)) }
            : prev,
        );
        showToast('error', '收藏失败，请稍后重试');
      }
    },
    [token, showToast],
  );

  const handleTagClick = useCallback(
    (tag: string) => {
      handleSearch(tag);
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [handleSearch],
  );

  const gridClass = useMemo(
    () => `gallery-grid${showPreview ? '' : ' gallery-grid--compact'}`,
    [showPreview],
  );

  const goToPage = (next: number) => {
    setPagination({ query: q, page: next });
    resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="gallery-page">
      <header className="gallery-hero">
        <div className="gallery-hero__inner">
          <h1 className="gallery-hero__title">作品广场</h1>
          {data && !loading && <span className="gallery-total">{q ? `${data.total} 个结果` : `${data.total} 件公开作品`}</span>}
        </div>
      </header>

      {/* ─── 结果栏：紧贴导航栏，排序在左、统计在右；搜索词来自地址栏 ─── */}
      <div className="gallery-bar">
        <div className="gallery-bar__inner button-group-container">
          <div
            className="gallery-sort"
            role="tablist"
            aria-label="排序方式"
          >
            <button
              className={`gallery-sort__btn${sort === 'newest' ? ' is-active' : ''}`}
              onClick={() => handleSort('newest')}
              role="tab"
              aria-selected={sort === 'newest'}
              type="button"
            >
              最新
            </button>
            <button
              className={`gallery-sort__btn${sort === 'hot' ? ' is-active' : ''}`}
              onClick={() => handleSort('hot')}
              role="tab"
              aria-selected={sort === 'hot'}
              type="button"
            >
              最热
            </button>
          </div>

          <div className="gallery-bar__meta button-group">
            {q ? (
              <span className="gallery-bar__query">
                <span>搜索「{q}」</span>
                <button
                  className="gallery-bar__clear"
                  onClick={() => handleSearch('')}
                  type="button"
                >
                  清空
                </button>
              </span>
            ) : null}

            {token ? (
              <Link
                className="gallery-bar__mine"
                to="/works"
              >我的作品
              </Link>
            ) : null}

            <button
              className={`gallery-bar__preview${showPreview ? ' is-on' : ''}`}
              onClick={() => setShowPreview((v) => !v)}
              type="button"
              aria-pressed={showPreview}
              title={showPreview ? '收起实时预览（更省性能）' : '展开实时预览'}
              aria-label={showPreview ? '收起实时预览' : '展开实时预览'}
            >
              实时预览
              <span
                className="gallery-bar__switch"
                aria-hidden="true"
              >
                <span className="gallery-bar__thumb" />
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* ─── 结果 ─── */}
      <div
        className="gallery-results button-group-container"
        ref={resultsRef}
      >
        {loading ? (
          <div className={gridClass}>
            {Array.from({ length: 4 }, (
              _,
              i
            ) => <SkeletonCard key={i} />)}
          </div>
        ) : failed ? (
          <div className="gallery-state">
            <button
              className="retry-button"
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
            >重新加载作品
            </button>
          </div>
        ) : works.length === 0 ? (
          <div className="gallery-state">
            <p className="gallery-state__title">{q ? '没有匹配的作品' : '广场上还没有公开作品'}</p>
            <p className="gallery-state__hint">
              {q ? '试试其他关键词，或清空搜索查看全部作品。' : '在对话中生成组件后，可以将作品发布到广场。'}
            </p>
            {q ? (
              <button
                className="gallery-state__btn"
                onClick={() => handleSearch('')}
                type="button"
              >清空搜索
              </button>
            ) : (
              <Link
                className="gallery-state__btn"
                to="/chat"
              >创建组件
              </Link>
            )}
          </div>
        ) : (
          <>
            <div className={gridClass}>
              {works.map((work) => (
                <WorkCard
                  key={work.id}
                  work={work}
                  showPreview={showPreview}
                  onToggleFavorite={handleToggleFavorite}
                  onTagClick={handleTagClick}
                />
              ))}
            </div>

            <p className="gallery-summary">本页共 {pageCounts.favorite} 次收藏、{pageCounts.reference} 次引用</p>
            {totalPages > 1 ? (
              <nav
                className="gallery-pager button-group"
                aria-label="分页"
              >
                <button
                  className="gallery-pager__btn"
                  disabled={page <= 1}
                  onClick={() => goToPage(page - 1)}
                  type="button"
                >
                  上一页
                </button>
                <span className="gallery-pager__info">
                  <b>{page}</b> / {totalPages}
                </span>
                <button
                  className="gallery-pager__btn"
                  disabled={page >= totalPages}
                  onClick={() => goToPage(page + 1)}
                  type="button"
                >
                  下一页
                </button>
              </nav>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

export default Gallery;
