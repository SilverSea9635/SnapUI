import { UserAvatar } from '@/components/UserAvatar';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuthStore, useUIStore } from '@/stores';
import { NavSearch } from '@/components/NavSearch';
import './Layout.css';

const navigation = [
  { to: '/chat', title: '对话创作' },
  { to: '/designs', title: '设计工作台' },
  { to: '/gallery', title: '作品广场' },
  { to: '/works', title: '我的作品', requiresUser: true },
  { to: '/history', title: '对话历史', requiresUser: true },
];

function Layout() {
  const { pathname, key } = useLocation();
  const isDesignRoute = pathname === '/designs' || pathname.startsWith('/designs/');
  const [menuLocation, setMenuLocation] = useState<string | null>(null);
  const menuOpen = menuLocation === key;
  if (menuLocation !== null && !menuOpen) setMenuLocation(null);
  const navRef = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const theme = useUIStore((s) => s.theme);
  const nextThemeLabel = theme === 'light' ? '暗色模式' : '亮色模式';
  const toggleTheme = useUIStore((s) => s.toggleTheme);
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const fetchUser = useAuthStore((s) => s.fetchUser);
  const token = useAuthStore((s) => s.token);
  const clearError = useAuthStore((s) => s.clearError);

  useEffect(() => {
    clearError();
  }, [pathname, clearError]);

  // On mount: if token exists but user is null, restore user from API
  useEffect(() => {
    if (token && !user) fetchUser();
  }, [token, user, fetchUser]);

  useEffect(() => {
    if (!menuOpen) return;
    function closeOnOutsideClick(event: PointerEvent) {
      if (!navRef.current?.contains(event.target as Node)) setMenuLocation(null);
    }
    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
  }, [menuOpen]);

  return (
    <div className={isDesignRoute ? 'page page--design' : 'page'}>
      {/* ─── Nav ─── */}
      <nav
        className="nav"
        ref={navRef}
        aria-label="主导航"
        onBlur={(event) => {
          if (menuOpen && !event.currentTarget.contains(event.relatedTarget)) setMenuLocation(null);
        }}
        onKeyDownCapture={(event) => {
          if (event.key !== 'Escape' || !menuOpen || !menuButton.current?.getClientRects().length) return;
          event.preventDefault();
          event.stopPropagation();
          setMenuLocation(null);
          menuButton.current.focus();
        }}
      >
        <Link
          className="nav__logo"
          to="/"
        >
          SnapUI
        </Link>
        <button
          className="nav__menu-toggle"
          type="button"
          ref={menuButton}
          aria-controls="primary-nav-links"
          aria-expanded={menuOpen}
          onClick={() => setMenuLocation(menuOpen ? null : key)}
        >
          <span
            className="nav__menu-icon"
            aria-hidden="true"
          />
          菜单
        </button>
        <ul
          className={menuOpen ? 'nav__links nav__links--open' : 'nav__links'}
          id="primary-nav-links"
        >
          {navigation.filter(item => user || !item.requiresUser).map(item => (
            <li key={item.to}>
              <NavLink
                className="nav__link"
                to={item.to}
              >
                {item.title}
              </NavLink>
            </li>
          ))}
          <li className="nav__search-slot"><NavSearch /></li>
          {user ? (
            <>
              <li className="nav__user">
                <NavLink
                  className="nav__username"
                  to="/profile"
                >
                  <span className="nav__avatar">
                    <UserAvatar
                      avatar={user.avatar}
                      nickname={user.nickname}
                    />
                  </span>
                  <span className="nav__nickname">{user.nickname}</span>
                </NavLink>
                <button
                  className="nav__link nav__logout"
                  onClick={logout}
                  type="button"
                >退出
                </button>
              </li>
            </>
          ) : (
            <li>
              <NavLink
                className="nav__link nav__link--login"
                to="/login"
              >
                登录
              </NavLink>
            </li>
          )}
          <li>
            <button
              className="theme-toggle"
              onClick={toggleTheme}
              type="button"
              title={`切换到${nextThemeLabel}`}
              aria-label={`切换到${nextThemeLabel}`}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {theme === 'light' ? (
                  <path d="M20 14.3A8.6 8.6 0 0 1 9.7 4a8.3 8.3 0 1 0 10.3 10.3Z" />
                ) : (
                  <>
                    <circle
                      cx="12"
                      cy="12"
                      r="4"
                    />
                    <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
                  </>
                )}
              </svg>
              <span className="theme-toggle__label">{nextThemeLabel}</span>
            </button>
          </li>
        </ul>
      </nav>

      <Outlet />

      {/* ─── Footer ─── */}
      <footer className="footer">
        <span>© 2026 SnapUI</span>
        <ul className="footer__links">
          <li>
            <a
              className="footer__link"
              href="https://github.com/SilverSea9635/SnapUI"
              target="_blank"
              rel="noreferrer"
            >
              GitHub
            </a>
          </li>
          <li>
            <Link
              className="footer__link"
              to="/chat"
            >
              对话创作
            </Link>
          </li>
        </ul>
      </footer>
    </div>
  );
}

export default Layout;
