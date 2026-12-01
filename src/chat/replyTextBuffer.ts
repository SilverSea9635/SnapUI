const streamUpdateIntervalMs = 50;

export function createReplyTextBuffer(
  onFlush: (text: string) => void,
  signal: AbortSignal
) {
  let pendingText = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let hasReceivedText = false;

  function take() {
    clearTimeout(timer);
    timer = undefined;
    const text = pendingText;
    pendingText = '';
    return text;
  }

  function append(text: string) {
    if (!text) return;
    if (!hasReceivedText) {
      hasReceivedText = true;
      onFlush(text);
      return;
    }

    pendingText += text;
    if (timer !== undefined) return;
    timer = setTimeout(() => {
      // 停止时由调用方取出尾段，和已显示的回复一起保留。
      if (!signal.aborted) onFlush(take());
    }, streamUpdateIntervalMs);
  }

  return { append, take };
}
