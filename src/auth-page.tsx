import { Mark, IcArrow } from './brand'
import { Rings } from './components'
import { LangSwitch, useT } from './i18n/server'

type Mode = 'login' | 'signup'

export const AuthPage = ({ mode, next }: { mode: Mode; next: string }) => {
  const tr = useT()
  const signup = mode === 'signup'
  const other = signup ? '/login' : '/signup'
  const query = next !== '/app' ? `?next=${encodeURIComponent(next)}` : ''
  return (
    <main class="auth" id="main">
      <div class="atmos" aria-hidden="true">
        <div class="atmos__wash"></div>
        <div class="atmos__grain"></div>
      </div>
      <Rings count={4} base={140} step={110} size={1000} />
      <div class="auth__lang">
        <LangSwitch />
      </div>
      <div class="auth__card">
        <a class="auth__brand" href="/" aria-label={tr('common.home')}>
          <Mark size={34} draw title="Edusion" />
        </a>
        <h1 class="serif-accent">{signup ? tr('auth.create_title') : tr('auth.welcome')}</h1>
        <p class="auth__sub">{signup ? tr('auth.signup_sub') : tr('auth.login_sub')}</p>
        <form class="auth__form" id="auth-form" data-mode={mode} data-next={next} novalidate>
          {signup && (
            <label class="auth__field">
              <span>{tr('auth.name')}</span>
              <input class="ws-input" type="text" name="name" autocomplete="name" maxlength={80} required aria-describedby="auth-err" />
            </label>
          )}
          <label class="auth__field">
            <span>{tr('auth.email')}</span>
            <input class="ws-input" type="email" name="email" autocomplete="email" maxlength={254} required aria-describedby="auth-err" />
          </label>
          <label class="auth__field">
            <span>{tr('auth.password')}</span>
            <input class="ws-input" type="password" name="password" autocomplete={signup ? 'new-password' : 'current-password'} minlength={signup ? 8 : 1} maxlength={128} required aria-describedby={signup ? 'pw-hint auth-err' : 'auth-err'} />
            {signup && <small id="pw-hint">{tr('auth.pw_hint')}</small>}
          </label>
          <p class="auth__err" id="auth-err" role="alert"></p>
          <button class="btn btn-primary auth__submit" type="submit">
            {signup ? tr('auth.create') : tr('auth.login')}
            <IcArrow class="arrow" width="15" height="15" />
          </button>
        </form>
        <p class="auth__switch">
          {signup ? tr('auth.have_account') : tr('auth.new_here')} <a href={other + query}>{signup ? tr('auth.login') : tr('auth.create_link')}</a>
        </p>
      </div>
    </main>
  )
}
