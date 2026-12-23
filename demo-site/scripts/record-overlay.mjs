// Runs inside the recorded page. Adds a cursor marker and the step caption bar
// so the video shows which action is running. The site itself is not changed.
export const OVERLAY_CSS = `
  body { padding-bottom: 96px !important; }
  #demo-cursor {
    position: fixed;
    left: 0;
    top: 0;
    width: 20px;
    height: 20px;
    pointer-events: none;
    z-index: 2147483647;
  }
  #demo-cursor .dot {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: 50%;
    border: 2px solid #171714;
    background: rgba(255, 253, 248, 0.92);
    box-shadow: 0 2px 8px rgba(23, 23, 20, 0.28);
    transition: transform 120ms ease, background 120ms ease;
  }
  #demo-cursor.is-down .dot {
    transform: scale(1.5);
    background: rgba(183, 130, 43, 0.45);
    border-color: #b7822b;
  }
  #demo-caption {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 2147483646;
    display: flex;
    align-items: baseline;
    gap: 18px;
    padding: 16px 32px 18px;
    background: #171714;
    color: #f4f1ea;
    box-shadow: 0 -8px 24px rgba(23, 23, 20, 0.18);
    transform: translateY(105%);
    transition: transform 260ms ease;
    font-family: ui-sans-serif, -apple-system, "Helvetica Neue", Arial, sans-serif;
  }
  #demo-caption.is-visible { transform: translateY(0); }
  #demo-caption .demo-kicker {
    flex: none;
    padding-top: 4px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: #d9a441;
    white-space: nowrap;
  }
  #demo-caption .demo-text {
    margin: 0;
    font-family: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif;
    font-size: 20px;
    line-height: 1.28;
  }
`;

export function installOverlay() {
  if (document.getElementById("demo-caption")) return;

  const cursor = document.createElement("div");
  cursor.id = "demo-cursor";
  cursor.innerHTML = '<span class="dot"></span>';
  document.body.appendChild(cursor);

  const place = (x, y) => {
    cursor.style.transform = `translate3d(${x - 10}px, ${y - 10}px, 0)`;
  };
  document.addEventListener(
    "mousemove",
    (event) => place(event.clientX, event.clientY),
    true,
  );
  document.addEventListener("mousedown", (event) => {
    place(event.clientX, event.clientY);
    cursor.classList.add("is-down");
  }, true);
  document.addEventListener(
    "mouseup",
    () => cursor.classList.remove("is-down"),
    true,
  );

  const bar = document.createElement("div");
  bar.id = "demo-caption";
  bar.innerHTML = '<span class="demo-kicker"></span><p class="demo-text"></p>';
  document.body.appendChild(bar);

  window.__demoCaption = (kicker, text) => {
    bar.querySelector(".demo-kicker").textContent = kicker;
    bar.querySelector(".demo-text").textContent = text;
    bar.classList.add("is-visible");
  };
}
