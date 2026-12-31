type DialogState = {
  title: string;
  open: boolean;
  locale?: string;
  tone?: "default" | "danger";
  busy?: boolean;
  error?: string;
  onConfirm: () => void;
  onCancel: () => void;
};

export function assertConfirmDialog(
  render: (state: DialogState) => void | Promise<void>,
  framework: "angular" | "preact" | "react" | "svelte" | "vue",
): Promise<void>;
