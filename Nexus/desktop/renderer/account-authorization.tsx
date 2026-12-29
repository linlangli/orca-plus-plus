import { Input } from '@/components/ui/input'
import { isCodexBrowserUrl, type AccountState } from '../../protocol/account'
export function AccountAuthorization({
  state,
  answer,
  setAnswer
}: {
  state: Extract<AccountState, { status: 'pending' }>
  answer: string
  setAnswer: (s: string) => void
}) {
  return !state.url ? (
    <p role="status" className="mt-3">
      请在 Claude Code 打开的浏览器中完成登录，完成后会自动更新。
    </p>
  ) : isCodexBrowserUrl(state.url) ? (
    <p role="status" className="mt-3">
      请在浏览器中完成 ChatGPT 登录，授权后 Nexus 会自动更新账户。
    </p>
  ) : !state.userCode ? (
    <div className="mt-3 space-y-2">
      <p>在 Google 授权后，粘贴授权码或完整回调地址。</p>
      <Input
        type="password"
        value={answer}
        autoComplete="off"
        aria-label="Google 授权码"
        placeholder="授权码或回调地址"
        onChange={(e) => setAnswer(e.target.value)}
      />
    </div>
  ) : (
    <>
      <p className="mt-3">在官方授权页输入一次性登录码，完成后会自动检查账户。</p>
      <p
        className="my-3 select-all rounded-lg bg-muted py-2.5 text-center font-mono text-lg font-semibold tracking-wider"
        aria-label="一次性登录码"
      >
        {state.userCode}
      </p>
      <p className="text-muted-foreground">
        仅在 auth.openai.com 使用，勿向他人分享。关闭会取消本次授权。
      </p>
    </>
  )
}
