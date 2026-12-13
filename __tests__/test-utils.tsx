import { render } from "@testing-library/react";
import { ToastProvider } from "@/components/ui/Toast";

/**
 * 画面と同じ前提で描画する。
 * 保存や削除の失敗通知は ToastProvider の下でしか動かないため、
 * 実際のレイアウトと同じように包む。
 */
export function renderApp(ui: React.ReactElement) {
  return render(<ToastProvider>{ui}</ToastProvider>);
}
