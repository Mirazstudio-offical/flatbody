/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { Component, type ReactNode } from 'react';
import { isChunkLoadError, showStaleBuildNotice } from '../staleBuildNotice';

interface State {
  failed: boolean;
}

// Suspense + граница ошибок для ленивых модалов. Если чанк пропал после деплоя,
// модал просто не рисуется, игра под ним продолжает работать, а игрок видит плашку
// с предложением обновить страницу. Остальные ошибки отдаём наверх в AppErrorBoundary.
export class LazyBoundary extends Component<{ children: ReactNode }, State> {
  public override state: State = { failed: false };

  static getDerivedStateFromError(error: unknown): State | null {
    return isChunkLoadError(error) ? { failed: true } : null;
  }

  override componentDidCatch(error: unknown) {
    if (isChunkLoadError(error)) showStaleBuildNotice();
  }

  override render() {
    if (this.state.failed) return null;
    return <React.Suspense fallback={null}>{this.props.children}</React.Suspense>;
  }
}
