import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuthStore, useUIStore } from '@/stores';
import WorksPage from './WorksPage';
import { ModelManager } from '@/components/ModelManager';
import { UserAvatar } from '@/components/UserAvatar';
import { readFileAsDataUrl } from '@/utils/file';
import './Auth.css';
import './Profile.css';

function Profile() {
  const navigate = useNavigate();
  const [ searchParams, setSearchParams ] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const activeTab = requestedTab === 'works' || requestedTab === 'models' ? requestedTab : 'info';
  // 第一次打开才加载作品，之后切换只隐藏面板，保留列表与编辑状态。
  const [ worksVisited, setWorksVisited ] = useState(activeTab === 'works');
  if (activeTab === 'works' && !worksVisited) setWorksVisited(true);
  const selectTab = (tab: 'info' | 'works' | 'models') => {
    if (tab === activeTab) return;
    const next = new URLSearchParams(searchParams);
    if (tab !== 'info') next.set('tab', tab);
    else next.delete('tab');
    setSearchParams(next);
  };
  const { user, isLoading, updateProfile, changePassword, fetchUser } = useAuthStore();
  const showToast = useUIStore((s) => s.showToast);

  // Profile form
  const [ nickname, setNickname ] = useState(user?.nickname ?? '');
  const [ avatarUploading, setAvatarUploading ] = useState(false);

  const handleAvatarUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || avatarUploading) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('error', '头像原图大小不能超过 2MB，请选择较小的图片。');
      return;
    }
    if (![ 'image/png', 'image/jpeg', 'image/webp' ].includes(file.type)) {
      showToast('error', '请选择 PNG、JPEG 或 WebP 图片。');
      return;
    }
    setAvatarUploading(true);
    try {
      const data = await readFileAsDataUrl(file);
      await useAuthStore.getState().uploadAvatar(data, file.type);
      showToast('success', '头像已更新');
    } catch (error) {
      showToast('error', error instanceof Error ? error.message : '头像上传失败，请稍后重试');
    } finally {
      setAvatarUploading(false);
    }
  };

  // Password form
  const [ currentPwd, setCurrentPwd ] = useState('');
  const [ newPwd, setNewPwd ] = useState('');
  const [ confirmPwd, setConfirmPwd ] = useState('');
  const [ passwordMismatch, setPasswordMismatch ] = useState(false);

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await updateProfile({ nickname });
    if (ok) {
      showToast('success', '个人资料已更新');
      fetchUser();
    } else {
      showToast('error', useAuthStore.getState().error || '保存失败，请重试。');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMismatch(false);

    if (newPwd.length < 6) {
      showToast('error', '新密码至少 6 位');
      return;
    }
    if (newPwd !== confirmPwd) {
      setPasswordMismatch(true);
      showToast('error', '两次输入的密码不一致');
      return;
    }

    const ok = await changePassword(currentPwd, newPwd);
    if (ok) {
      showToast('success', '密码修改成功');
      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
    } else {
      showToast('error', useAuthStore.getState().error || '修改密码失败，请重试。');
    }
  };

  return (
    <div className="profile-page">
      <div className="profile-card">
        <button
          className="profile-card__back"
          onClick={ () => navigate(-1) }
          type="button"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <line
              x1="19"
              y1="12"
              x2="5"
              y2="12"
            />
            <polyline points="12 19 5 12 12 5"/>
          </svg>
          返回
        </button>

        {/* ─── Avatar ─── */ }
        <div className="profile-card__header">
          <div className="profile-card__avatar">
            <UserAvatar
              avatar={ user?.avatar }
              nickname={ user?.nickname }
            />
          </div>
          <div>
            <h1 className="profile-card__title">{ user?.nickname || '我的账号' }</h1>
            <p className="profile-card__subtitle">{ user?.email }</p>
          </div>
        </div>

        <div
          className="profile-tabs"
          role="tablist"
          aria-label="个人中心"
        >
          { ( [ { key:'info', label:'个人信息' }, { key:'works', label:'个人作品集' }, {
            key:'models',
            label:'模型管理'
          } ] as const ).map(({ key, label }) => (
            <button
              key={ key }
              id={ `profile-tab-${ key }` }
              type="button"
              role="tab"
              aria-selected={ activeTab === key }
              aria-controls={ `profile-panel-${ key }` }
              tabIndex={ activeTab === key ? 0 : -1 }
              className={ `profile-tab${ activeTab === key ? ' is-active' : '' }` }
              onClick={ () => selectTab(key) }
              onKeyDown={ (event) => {
                if ([ 'ArrowLeft', 'ArrowRight', 'Home', 'End' ].includes(event.key)) {
                  event.preventDefault();
                  const tabs = [ 'info', 'works', 'models' ] as const;
                  const index = tabs.indexOf(activeTab);
                  const next = tabs[event.key === 'Home' ? 0 : event.key === 'End' ? 2 : ( index + ( event.key === 'ArrowLeft' ? 2 : 1 ) ) % 3];
                  selectTab(next);
                  document.getElementById(`profile-tab-${ next }`)?.focus();
                }
              } }
            >{ label }
            </button>
          )) }
        </div>
        <div
          id="profile-panel-info"
          role="tabpanel"
          aria-labelledby="profile-tab-info"
          hidden={ activeTab !== 'info' }
        >
          <div className="profile-settings">
            <section className="profile-section">
              <h2 className="profile-card__section-title">基本资料</h2>
              {/* ─── Profile Form ─── */ }
              <form
                className="auth-form"
                onSubmit={ handleProfileSave }
              >
                <label className="auth-form__field">
                  <span className="auth-form__label">昵称</span>
                  <input
                    className="auth-form__input"
                    type="text"
                    placeholder="您的昵称"
                    value={ nickname }
                    onChange={ (e) => setNickname(e.target.value) }
                    required
                  />
                </label>

                <label className="auth-form__field">
                  <span className="auth-form__label">自定义头像</span>
                  <input
                    className="auth-form__input"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    aria-describedby="avatar-hint"
                    disabled={ avatarUploading || isLoading }
                    onChange={ handleAvatarUpload }
                  />
                  <span
                    className="profile-avatar-hint"
                    id="avatar-hint"
                  >支持 PNG、JPEG、WebP，原图最大 2MB。选择后自动上传。
                  </span>
                </label>
                {avatarUploading && (
                  <p
                    className="profile-avatar-hint"
                    role="status"
                  >
                    头像上传中…
                  </p>
                )}
                <button
                  className="auth-form__btn"
                  type="submit"
                  disabled={ isLoading || avatarUploading }
                >
                  { isLoading ? '保存中...' : '保存资料' }
                </button>
              </form>

            </section>
            <section className="profile-section">

              <h2 className="profile-card__section-title">修改密码</h2>

              <form
                className="auth-form"
                onSubmit={ handleChangePassword }
              >
                <label className="auth-form__field">
                  <span className="auth-form__label">当前密码</span>
                  <input
                    className="auth-form__input"
                    type="password"
                    placeholder="输入当前密码"
                    value={ currentPwd }
                    onChange={ (e) => setCurrentPwd(e.target.value) }
                    required
                  />
                </label>

                <label className="auth-form__field">
                  <span className="auth-form__label">新密码</span>
                  <input
                    className="auth-form__input"
                    type="password"
                    placeholder="至少 6 位"
                    value={ newPwd }
                    onChange={ (e) => { setNewPwd(e.target.value); setPasswordMismatch(false); } }
                    minLength={ 6 }
                    required
                  />
                </label>

                <label className="auth-form__field">
                  <span className="auth-form__label">确认新密码</span>
                  <input
                    className="auth-form__input"
                    type="password"
                    placeholder="再次输入新密码"
                    value={ confirmPwd }
                    aria-invalid={passwordMismatch || undefined}
                    onChange={ (e) => { setConfirmPwd(e.target.value); setPasswordMismatch(false); } }
                    required
                  />
                </label>

                <button
                  className="auth-form__btn"
                  type="submit"
                  disabled={ isLoading }
                >
                  { isLoading ? '修改中...' : '修改密码' }
                </button>
              </form>

            </section>
          </div>
          <h2 className="profile-card__section-title profile-account-title">账号信息</h2>
          <div className="profile-card__info">
            <div className="profile-card__info-row">
              <span className="profile-card__info-label">邮箱</span>
              <span className="profile-card__info-value">{ user?.email }</span>
            </div>
            <div className="profile-card__info-row">
              <span className="profile-card__info-label">注册时间</span>
              <span className="profile-card__info-value">{ user?.created_at ? new Date(user.created_at).toLocaleDateString('zh-CN') : '-' }
              </span>
            </div>
          </div>
        </div>
        <div
          id="profile-panel-works"
          role="tabpanel"
          aria-labelledby="profile-tab-works"
          hidden={ activeTab !== 'works' }
        >
          { worksVisited && <WorksPage embedded/> }
        </div>
        <div
          id="profile-panel-models"
          role="tabpanel"
          aria-labelledby="profile-tab-models"
          hidden={ activeTab !== 'models' }
        >
          { activeTab === 'models' && <ModelManager/> }
        </div>
      </div>
    </div>
  );
}

export default Profile;
