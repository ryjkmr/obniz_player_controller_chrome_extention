// 多重起動ガード
if (window.__obnizPlayerExtLoaded) {
  console.log("[obniz-ext] already loaded");
} else {
  window.__obnizPlayerExtLoaded = true;

  (function () {
    const SKIP_TIME_FWD = 10;         // 秒
    const SKIP_TIME_RWD = 5;         // 秒
    const OBNIZ_ID = "XXXX-XXXX"; //使用するobniz端末のIDを設定

    // その時点での最新 <video> を返す
    function currentVideo() {
      return document.querySelector("video") || null;
    }

    // 立ち上がりエッジのみ
    function onEdge(fn) {
      let prev = false;
      return (pressed) => {
        if (pressed && !prev) fn();
        prev = pressed;
      };
    }

    // <video> の出現を待つ（必要な場面で使用）
    function waitForVideo(timeoutMs = 15000) {
      return new Promise((resolve, reject) => {
        const v0 = currentVideo();
        if (v0) return resolve(v0);

        const timer = setTimeout(() => {
          obs.disconnect();
          reject(new Error("video element not found (timeout)"));
        }, timeoutMs);

        const obs = new MutationObserver(() => {
          const v = currentVideo();
          if (v) {
            clearTimeout(timer);
            obs.disconnect();
            resolve(v);
          }
        });
        obs.observe(document.documentElement || document.body, {
          childList: true,
          subtree: true
        });
      });
    }

    let obniz = null;
    let buttonsWired = false; // 配線一度きり

    function setupButtonsOnce() {
      if (buttonsWired) return;
      buttonsWired = true;

      // Button配線（都度 video を取り直すため古い参照に縛られない）
      const button1 = obniz.wired("Button", { signal: 0, gnd: 11 });
      button1.onchange = onEdge(() => {
        const v = currentVideo();
        if (!v) return console.warn("[obniz-ext] no video");
        console.log("[obniz-ext] button1: -", SKIP_TIME_RWD, "sec");
        try { v.currentTime = Math.max(0, v.currentTime - SKIP_TIME_RWD); } catch {}
      });

      const button2 = obniz.wired("Button", { signal: 1 });
      button2.onchange = onEdge(() => {
        const v = currentVideo();
        if (!v) return console.warn("[obniz-ext] no video");
        console.log("[obniz-ext] button2: play/pause");
        try { v.paused ? v.play() : v.pause(); } catch {}
      });

      const button3 = obniz.wired("Button", { signal: 2 });
      button3.onchange = onEdge(() => {
        const v = currentVideo();
        if (!v) return console.warn("[obniz-ext] no video");
        console.log("[obniz-ext] button3: +", SKIP_TIME_FWD, "sec");
        try { v.currentTime = v.currentTime + SKIP_TIME_FWD; } catch {}
      });

      // 速度トグル（1.0 ↔ 2.0）
      const button4 = obniz.wired("Button", { signal: 3 });
      button4.onchange = onEdge(() => {
        const v = currentVideo();
        if (!v) return console.warn("[obniz-ext] no video");
        try {
          const next = (v.playbackRate === 2) ? 1 : 2;
          v.playbackRate = next;
          console.log(`[obniz-ext] button4: playbackRate -> ${next}`);
          try { obniz.display && obniz.display.print(`rate: ${next}x`); } catch {}
        } catch (e) {
          console.warn("[obniz-ext] failed to toggle playbackRate", e);
        }
      });
    }

    async function start() {
      console.log("[obniz-ext] start() invoked");

      // SPA直後などで video を確保
      const v = await waitForVideo().catch(() => null);
      if (!v) {
        console.warn("[obniz-ext] video not found");
        return;
      }

      // Obniz 準備
      if (!obniz) {
        if (typeof Obniz !== "function") {
          console.error("[obniz-ext] Obniz library not loaded.");
          return;
        }
        obniz = new Obniz(OBNIZ_ID /*, { debug: true } */);

        // onconnect は上書きしないようラップ
        const prevOnConnect = obniz.onconnect;
        obniz.onconnect = function () {
          try { prevOnConnect && prevOnConnect(); } catch {}
          console.log("[obniz-ext] connected");
          try { obniz.display && obniz.display.print("Player ready!"); } catch {}
          // ★ 接続完了後に配線
          try {
            setupButtonsOnce();
          } catch (e) {
            console.error("[obniz-ext] wiring failed after connect", e);
          }
        };

        const prevOnClose = obniz.onclose;
        obniz.onclose = function () {
          try { prevOnClose && prevOnClose(); } catch {}
          console.log("[obniz-ext] disconnected");
        };
      }

      // 既に接続済みなら即配線、未接続なら onconnect で配線
      // （obniz の状態プロパティ名はバージョン差があるため防御的に判定）
      const connected =
        (obniz.connectionState && String(obniz.connectionState).toLowerCase() === "connected") ||
        (typeof obniz.connected === "boolean" && obniz.connected === true);

      if (connected) {
        try { setupButtonsOnce(); } catch (e) {
          console.error("[obniz-ext] wiring failed on already-connected", e);
        }
      }

      console.log("[obniz-ext] ready on current video");
    }

    // 初回起動
    start();

    // アイコンクリック → 再初期化（動画取り直し）
    chrome.runtime?.onMessage?.addListener((msg) => {
      if (msg && msg.type === "OBNIZ_EXT_REINIT") {
        console.log("[obniz-ext] reinit requested");
        start();
      }
    });
  })();
}
