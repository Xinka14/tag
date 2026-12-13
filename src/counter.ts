export function setupCounter(element: HTMLButtonElement) {
  // 使用局部变量保存计数，避免依赖 DOM 文本解析状态。
  let counter = 0;
  const setCounter = (count: number) => {
    counter = count;
    element.innerHTML = `Count is ${counter}`;
  };
  element.addEventListener("click", () => setCounter(counter + 1));
  setCounter(0);
}
