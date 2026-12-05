/**
 * 畫面上是否有開著的確認框。全域快捷鍵要先問這個：原生 confirm() 會擋住 JS，站內確認框不會。
 * 獨立成檔是為了讓快捷鍵 hook 不必匯入彈窗元件（首屏 JS）。
 */
export const isConfirmDialogOpen = (): boolean => !!document.querySelector('[role="alertdialog"][data-state="open"]');
