import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore, useUIStore } from '@/stores';
import './Auth.css';

function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isLoading } = useAuthStore();
  const showToast = useUIStore((state) => state.showToast);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const formRef = useRef<HTMLFormElement>(null);

  const handleSubmit = async (e: React.SubmitEvent) => {
    e.preventDefault();
    const ok = await login(email, password);
    if (!ok) {
      showToast('error', useAuthStore.getState().error || '登录失败，请重试。');
      return;
    }
    const { from = '/', fromState } = (location.state ?? {}) as { from?: string; fromState?: unknown };
    setTimeout(() => {
      navigate(from, { replace: true, state: fromState });
    }, 200);
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1 className="auth-card__title">登录 SnapUI</h1>

        <form
          className="auth-form"
          ref={formRef}
          onSubmit={handleSubmit}
        >
          <label className="auth-form__field">
            <span className="auth-form__label">邮箱</span>
            <input
              className="auth-form__input"
              type="email"
              name="username"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>

          <label className="auth-form__field">
            <span className="auth-form__label">密码</span>
            <input
              className="auth-form__input"
              type="password"
              name="password"
              placeholder="输入密码"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <Link
              className="auth-form__forgot"
              to="/forgot-password"
            >忘记密码？
            </Link>
          </label>

          <button
            className="auth-form__btn"
            type="submit"
            disabled={isLoading}
          >
            {isLoading ? '登录中...' : '登录'}
          </button>
        </form>

        <p className="auth-card__footer">
          还没有账号？
          <Link
            to="/register"
            state={location.state}
          >
            立即注册
          </Link>
        </p>
      </div>
    </div>
  );
}

export default Login;
