"use client";

import { Loader2, LockKeyhole } from "lucide-react";
import { useActionState } from "react";

import { button, field } from "@/components/ui";

import { login, type LoginState } from "./actions";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, { error: null });
  return (
    <form
      action={action}
      className="mx-auto mt-8 flex w-full max-w-sm flex-col gap-3 rounded-2xl border border-line bg-surface p-7 shadow-[0_8px_30px_-12px_rgba(15,26,46,0.15)]"
    >
      <span className="grid size-12 place-items-center rounded-xl bg-action-soft text-action">
        <LockKeyhole aria-hidden className="size-6" />
      </span>
      <h1 className="mt-2 text-2xl font-bold tracking-tight">Đăng nhập quản trị</h1>
      <p className="text-sm text-muted">Cần đăng nhập để bật lỗi giả lập và gửi message thử tới agent khác.</p>
      <input type="hidden" name="next" value={next} />
      <label htmlFor="password" className="mt-2 text-sm font-medium">
        Mật khẩu
      </label>
      <input
        id="password"
        name="password"
        type="password"
        required
        autoComplete="current-password"
        className={field}
      />
      {state.error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className={`${button.primary} mt-2`}
      >
        {pending && <Loader2 aria-hidden className="size-4 animate-spin" />}
        {pending ? "Đang đăng nhập" : "Đăng nhập"}
      </button>
    </form>
  );
}
