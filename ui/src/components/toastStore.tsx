export type ToastKind = "info" | "warning";

export interface ToastInput {
  kind: ToastKind;
  message: string;

  dedupeKey?: string;

  /** Leaves by itself after this long. Without it a warning stays until dismissed. */
  ttlMs?: number;
}

export interface Toast extends ToastInput {
  id: number;
}

const INFO_TTL_MS = 5_000;

class ToastStore {
  private toasts: Toast[] = [];
  private listeners = new Set<() => void>();
  private seq = 0;
  private timers = new Map<number, { handle?: number; left: number; since: number }>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  list = (): Toast[] => this.toasts;

  push(input: ToastInput): number {
    if (input.dedupeKey) {
      const existing = this.toasts.find((t) => t.dedupeKey === input.dedupeKey);
      if (existing) this.remove(existing.id);
    }
    const toast: Toast = { ...input, id: ++this.seq };
    this.toasts = [...this.toasts, toast];
    const ttl = toast.ttlMs ?? (toast.kind === "info" ? INFO_TTL_MS : undefined);
    if (ttl !== undefined) {
      this.timers.set(toast.id, { left: ttl, since: 0 });
      this.resume(toast.id);
    }
    this.notify();
    return toast.id;
  }

  pause(id: number): void {
    const timer = this.timers.get(id);
    if (timer?.handle === undefined) return;
    window.clearTimeout(timer.handle);
    timer.handle = undefined;
    timer.left -= Date.now() - timer.since;
  }

  resume(id: number): void {
    const timer = this.timers.get(id);
    if (!timer || timer.handle !== undefined) return;
    timer.since = Date.now();
    timer.handle = window.setTimeout(() => this.remove(id), timer.left);
  }

  dismiss(id: number): void {
    this.remove(id);
  }

  dismissKey(dedupeKey: string): void {
    for (const toast of this.toasts) {
      if (toast.dedupeKey === dedupeKey) this.remove(toast.id);
    }
  }

  clear(): void {
    for (const timer of this.timers.values()) window.clearTimeout(timer.handle);
    this.timers.clear();
    this.toasts = [];
    this.notify();
  }

  private remove(id: number): void {
    const timer = this.timers.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer.handle);
      this.timers.delete(id);
    }
    const next = this.toasts.filter((t) => t.id !== id);
    if (next.length !== this.toasts.length) {
      this.toasts = next;
      this.notify();
    }
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}

export const toastStore = new ToastStore();
