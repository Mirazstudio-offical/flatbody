/** Lets any screen open the single sign-in dialog mounted by AuthDialogHost. */
const listeners = new Set<() => void>();

export const openAuthDialog = (): void => listeners.forEach((listener) => listener());

export const onAuthDialogRequest = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
